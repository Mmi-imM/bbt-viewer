/*
 * bbt-store.js — 文件夹访问层(P1)
 *
 * 职责:
 *   1. 通过 File System Access API 打开/记住 Steam 存档文件夹
 *   2. 目录句柄持久化(IndexedDB),下次打开自动恢复(需用户授权)
 *   3. 拖放接入(优先 getAsFileSystemHandle → 可写;降级 webkitGetAsEntry → 只读)
 *   4. 扫描目录:枚举文件 → BBTFormat.parse → 返回地图条目
 *   5. 保存(P3 使用):写回原文件,先在 bbt-backups/ 子目录存 .bak
 *
 * 依赖:window.BBTFormat(format.js)
 */
window.BBTStore = (() => {
  "use strict";

  const T = (s, v) => (typeof window !== "undefined" && window.t ? window.t(s, v) : s);

  const F = window.BBTFormat;
  const BACKUP_DIR = "bbt-backups";

  // 已知非地图文件(快速跳过;parse 也会因过小/无效拒绝它们)
  const SKIP_NAME_RE = /^BattleBlockTheater(Config|Save)$/;

  const hasFSAccess = () =>
    typeof window.showDirectoryPicker === "function";

  // ---------- IndexedDB:句柄持久化 ----------
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("bbt-viewer", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("handles");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readwrite");
      tx.objectStore("handles").put(value, key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }

  async function idbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readonly");
      const req = tx.objectStore("handles").get(key);
      req.onsuccess = () => { db.close(); resolve(req.result || null); };
      req.onerror = () => { db.close(); reject(req.error); };
    });
  }

  // ---------- 文件夹:选择 / 恢复 ----------
  async function pickFolder() {
    const dir = await window.showDirectoryPicker({
      id: "bbt-remote",
      mode: "readwrite",
    });
    await idbSet("folderHandle", dir);
    return dir;
  }

  /*
   * 恢复上次记住的文件夹。
   * 返回 { dir, permission } —— permission: "granted" | "prompt" | "denied" | null(无记录)
   * "prompt" 表示已记住但需用户手势再次授权(app 应显示"重新授权"按钮)。
   */
  async function restoreSavedFolder() {
    let dir;
    try { dir = await idbGet("folderHandle"); } catch { return { dir: null, permission: null }; }
    if (!dir || typeof dir.entries !== "function") return { dir: null, permission: null };
    if (typeof dir.queryPermission !== "function") {
      // 旧式实现:直接可用
      return { dir, permission: "granted" };
    }
    const permission = await dir.queryPermission({ mode: "readwrite" });
    return { dir, permission };
  }

  async function requestSavedFolderPermission() {
    const { dir } = await restoreSavedFolder();
    if (!dir || typeof dir.requestPermission !== "function") return null;
    const p = await dir.requestPermission({ mode: "readwrite" });
    return p === "granted" ? dir : null;
  }

  // ---------- 扫描 ----------
  /*
   * 枚举目录中的地图文件并解析。
   * 返回 [{ name, handle(FileSystemFileHandle|null), size, model }]
   * 按文件名排序;不可解析的文件自动跳过(如 config/save)。
   */
  async function scanDirectory(dir) {
    const entries = [];
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind !== "file") continue;          // 子目录(save/ 等)
      if (name.endsWith(".bak")) continue;           // 本工具的备份
      if (SKIP_NAME_RE.test(name)) continue;
      let model = null;
      try {
        const file = await handle.getFile();
        const buf = await file.arrayBuffer();
        model = F.parse(new Uint8Array(buf));
        if (!model.ok) continue;
        entries.push({ name, handle, size: buf.byteLength, model });
      } catch (e) {
        // 读失败的文件直接跳过(权限/损坏)
        continue;
      }
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    return entries;
  }

  // ---------- 拖放 ----------
  /*
   * 处理 drop 事件。优先 DataTransferItem.getAsFileSystemHandle():
   *   - 目录 → 返回 { dir } (可读写)
   *   - 文件 → 返回 { files: [{name, bytes, model}] } (只读,无句柄)
   * 降级 webkitGetAsEntry() 递归遍历(只读)。
   */
  async function handleDrop(dataTransfer) {
    const items = dataTransfer.items;
    if (items && items.length && typeof items[0].getAsFileSystemHandle === "function") {
      const results = [];
      let dir = null, firstErr = null;
      for (let i = 0; i < items.length; i++) {
        let h = null;
        try {
          h = await items[i].getAsFileSystemHandle();
        } catch (err) {
          // 被浏览器判定为系统文件夹时会抛 SecurityError(仍有可能读到只读文件列表)
          if (!firstErr) firstErr = err;
          continue;
        }
        if (!h) continue;
        if (h.kind === "directory") {
          dir = h;
          await idbSet("folderHandle", h);
        } else {
          try { results.push(await readSingleFileHandle(h)); } catch { /* skip */ }
        }
      }
      if (dir) return { dir };
      if (results.length) return { dir: null, files: results.filter(Boolean) };
      if (firstErr) return { dir: null, files: [], error: firstErr };
    }
    // 降级:webkitGetAsEntry
    const entry = items && items[0] && items[0].webkitGetAsEntry
      ? items[0].webkitGetAsEntry() : null;
    if (!entry) return { dir: null, files: [] };
    const files = [];
    if (entry.isFile) {
      const f = await new Promise((res, rej) => entry.file(res, rej));
      const model = F.parse(new Uint8Array(await f.arrayBuffer()));
      if (model.ok) files.push({ name: entry.name, handle: null, size: f.size, model });
    } else if (entry.isDirectory) {
      await walkEntry(entry, "", files);
    }
    return { dir: null, files };
  }

  async function readSingleFileHandle(h) {
    if (SKIP_NAME_RE.test(h.name) || h.name.endsWith(".bak")) return null;
    const file = await h.getFile();
    const model = F.parse(new Uint8Array(await file.arrayBuffer()));
    if (!model.ok) return null;
    return { name: h.name, handle: h, size: file.size, model };
  }

  async function walkEntry(entry, prefix, out) {
    if (entry.isFile) {
      if (prefix || !entry.name.endsWith(".bak")) {
        try {
          const f = await new Promise((res, rej) => entry.file(res, rej));
          const model = F.parse(new Uint8Array(await f.arrayBuffer()));
          if (model.ok) out.push({ name: prefix + entry.name, handle: null, size: f.size, model });
        } catch { /* skip */ }
      }
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const child of batch) await walkEntry(child, prefix + entry.name + "/", out);
      }
    }
  }

  // ---------- 保存(P3 使用) ----------
  /*
   * 写回地图文件:
   *   1. 读现有内容 → 在 <dir>/bbt-backups/<name>.bak 存备份
   *   2. createWritable() 覆盖原文件
   * 返回 { backupName } 。dirHandle 用于创建备份子目录;fileHandle 必须来自该目录。
   */
  async function saveFile(fileHandle, dirHandle, bytes) {
    // 备份
    let backupName = null;
    try {
      const old = await fileHandle.getFile();
      const oldBytes = new Uint8Array(await old.arrayBuffer());
      const bakDir = await dirHandle.getDirectoryHandle(BACKUP_DIR, { create: true });
      const bakHandle = await bakDir.getFileHandle(fileHandle.name + ".bak", { create: true });
      const w = await bakHandle.createWritable();
      await w.write(oldBytes);
      await w.close();
      backupName = fileHandle.name + ".bak";
    } catch (e) {
      // 备份失败不阻塞保存(文件可能只读挂载等);调用方可检查返回值
      console.warn(T("备份失败:"), e);
    }
    // 写回
    const writable = await fileHandle.createWritable();
    await writable.write(bytes);
    await writable.close();
    return { backupName };
  }

  return {
    hasFSAccess, pickFolder, restoreSavedFolder, requestSavedFolderPermission,
    scanDirectory, handleDrop, saveFile, BACKUP_DIR,
  };
})();
