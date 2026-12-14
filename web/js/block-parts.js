/* Original BAF layers, positioned in the same coordinates as the comparison sprites. */
window.BBTBlockParts = (() => {
  "use strict";

  const tiles = window.BBT_PARTS_ATLAS;
  const SIZE = 128;
  const SOURCE_UNITS = 80;
  const fanPalette = [0, 1, 1, 0];
  const animation = {
    water: { start: 10, frameCount: 7, fps: 8 },
    checkpoint: { start: 0, frameCount: 6, fps: 8 },
    cloud: { start: 0, frameCount: 6, fps: 9 }
  };
  const sprites = new Map([
    [1, ["spawn", 0]], [6, ["exit", 0]], [9, ["move", 0]], [10, ["move", 1]],
    [11, ["water", 0]], [12, ["water", 1]], [20, ["cloud", 0]],
    [106, ["checkpoint", 0]], [107, ["checkpoint", 1]],
    [192, ["teamSpawn", 0]], [193, ["teamSpawn", 1]],
    [196, ["triggerButton", 0]], [197, ["triggerButton", 1]],
    [198, ["triggerBlock", 0]], [199, ["triggerBlock", 1]]
  ]);

  // Directions in the game assets are ordered up, down, left, right.
  [38, 36, 37, 35].forEach((id, direction) => sprites.set(id, ["laser", direction]));
  [43, 45, 41, 39].forEach((id, direction) => {
    sprites.set(id, ["fan", direction]);
    sprites.set(id + 1, ["fan", direction]);
  });
  for (let id = 63; id <= 70; id++) sprites.set(id, ["tele", id - 63]);
  // All twelve editor IDs use the red initial panel in the game palette.
  for (let id = 76; id <= 87; id++) sprites.set(id, ["click", 0]);

  const atlas = new Image();
  atlas.src = "res/block-parts.png?v=" + window.BBT_VER;
  const tintBuffer = document.createElement("canvas");
  tintBuffer.width = SIZE;
  tintBuffer.height = SIZE;
  const tintCtx = tintBuffer.getContext("2d");

  function has(id) { return sprites.has(id); }
  function ready() { return Boolean(atlas.naturalWidth); }
  function onLoad(callback) {
    if (ready()) callback();
    else atlas.addEventListener("load", callback, { once: true });
  }
  function animationGroup(id) {
    const name = sprites.get(id)?.[0];
    return animation[name] ? name : null;
  }
  function frameIndex(name, time, anim) {
    const entry = animation[name];
    return anim?.enabled ? anim.frameIndex(entry, time) : entry.start;
  }
  function frameKey(groups, time, anim) {
    if (!ready() || !anim?.enabled) return "";
    return Array.from(groups, group => frameIndex(group, time, anim)).join(",");
  }

  function part(ctx, key, x, y, w, h) {
    const [left, top] = tiles[key];
    ctx.drawImage(atlas, left, top, SIZE, SIZE, x, y, w, h);
  }
  function region(ctx, key, sx, sy, sw, sh, x, y, w, h) {
    const [left, top] = tiles[key];
    const scale = SIZE / SOURCE_UNITS;
    ctx.drawImage(atlas, left + sx * scale, top + sy * scale, sw * scale, sh * scale, x, y, w, h);
  }
  function tinted(ctx, key, colour, x, y, w, h, crop = null) {
    tintCtx.clearRect(0, 0, SIZE, SIZE);
    part(tintCtx, key, 0, 0, SIZE, SIZE);
    tintCtx.globalCompositeOperation = "multiply";
    tintCtx.fillStyle = colour;
    tintCtx.fillRect(0, 0, SIZE, SIZE);
    tintCtx.globalCompositeOperation = "destination-in";
    part(tintCtx, key, 0, 0, SIZE, SIZE);
    tintCtx.globalCompositeOperation = "source-over";
    if (crop) {
      const scale = SIZE / SOURCE_UNITS;
      ctx.drawImage(tintBuffer, ...crop.map(value => value * scale), x, y, w, h);
    } else ctx.drawImage(tintBuffer, x, y, w, h);
  }
  function draw(ctx, id, x, y, w, h, theme, time, anim, waterJoin) {
    const sprite = sprites.get(id);
    if (!sprite || !ready()) return false;
    const [name, variant] = sprite;
    const { style, colours, textures, teamTexture } = theme;
    const themed = name === "move" || name === "triggerButton" || name === "triggerBlock";
    const palette = name === "fan" ? fanPalette[variant] : themed ? variant : 0;
    const needsBase = themed || name === "tele" || (name === "fan" && style >= 9);
    if (needsBase && !textures[palette]) return false;
    const teamCube = name === "teamSpawn" ? teamTexture(variant) : null;
    if (name === "teamSpawn" && !teamCube) return false;

    function base(target, choice, dx = 43, dy = 34, width = 78, height = 68) {
      const texture = textures[choice];
      if (texture) target.drawImage(texture, dx, dy, width, height);
    }
    const frame = group => frameIndex(group, time, anim);

    ctx.save();
    ctx.translate(x, y);
    if (name === "checkpoint") {
      ctx.scale(w / 72, h / 55);
      ctx.translate(-46, -55);
      ctx.beginPath();
      ctx.rect(30, -8, 95, 63);
      ctx.clip();
    } else if (name === "water") {
      ctx.scale(w / 78, h / 52);
      ctx.translate(-42, -42);
    } else {
      ctx.scale(w / 68, h / 56);
      ctx.translate(-43, -46);
    }
    painters[name](ctx, variant, { base, colours, style, frame, teamCube, waterJoin, paintWidth: w });
    ctx.restore();
    return true;
  }

    function trace(ctx,points) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for(const point of points.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
    }
    function metalFace(ctx,points,colour) {
      trace(ctx,points);
      ctx.fillStyle=colour;
      ctx.fill();
    }
    function spin(ctx,key,x,y,w,h,angle) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      part(ctx,key,-w/2,-h/2,w,h);
      ctx.restore();
    }
    const waveContours = [[14,7,2,1,4,7,9,10,9,8,7],[17,7,1,1,6,12,14,15,13,11,9],[12,3,1,5,11,14,15,15,14,13,10],[10,2,2,5,9,14,13,12,11,6,2],[9,6,10,13,12,11,8,6,5,3,1],[17,8,6,5,3,3,5,8,10,10,9],[23,7,2,1,4,9,13,16,20,20,19]];
  function drawJoinedWater(ctx, contour, trim, join, pitch) {
    const start = join.left ? 41 : 42;
    const end = join.right ? 42 + pitch + 1 : 107;
    const wave = (y, amplitude) => contour.map((depth, index) => {
      const fraction = index / (contour.length - 1);
      const isSeam = (index === 0 && join.left) || (index === contour.length - 1 && join.right);
      return [start + (end - start) * fraction, y + (isSeam ? 8 : depth) * amplitude];
    });
    const top = wave(38, 0.17);
    if (!join.left) top[0][1] += 4;
    const surface = wave(50, 0.13);
    const lowerWave = wave(75, -0.25);
    if (!join.right) {
      metalFace(ctx, [[106, top.at(-1)[1]], [120, 38], [120, 79], [106, 88]], "#858789");
      ctx.save();
      ctx.translate(106, 85);
      ctx.transform(1, -0.52, 0, 1, 0, 0);
      tinted(ctx, "waterBase", trim, 0, 0, 14, 9, [1, 55, 62, 22]);
      ctx.restore();
    }
    metalFace(ctx, [...top, [end, 94], [start, 94]], "#7d7f81");
    metalFace(ctx, [...top, ...lowerWave.reverse()], "#989a9c");
    metalFace(ctx, [...top, ...surface.reverse()], "#a3a7a8");
    tinted(ctx, "waterBase", trim, start, 84, end - start, 11, [0, 46, 64, 34]);
  }

  const painters = {
    move(ctx, i, { base }) {
      base(ctx,i);
      // The face is cut from the selected cube so its pattern also reaches the panel surround.
      ctx.save();
      ctx.beginPath();
      ctx.rect(45,50,61,46);
      ctx.clip();
      base(ctx,i,38,40,86,62);
      ctx.restore();
      region(ctx,'move3',9,0,60,80,49,52,48,43);
      region(ctx,'move3',0,31,8,39,41,68,6,20);
      region(ctx,'move3',70,31,10,39,108,63,5,14);
      region(ctx,'move3',70,31,10,39,115,60,5,14);
    },
    water(ctx, i, { colours, frame, waterJoin, paintWidth }) {
      const x=42;
      const waterFrame=frame('water');
      const contour=waveContours[waterFrame-10];
      const trim=colours[i];
      if (waterJoin?.left || waterJoin?.right) {
        drawJoinedWater(ctx, contour, trim, waterJoin, 78 * waterJoin.pitch / paintWidth);
        return;
      }
      tinted(ctx,'water17','#989a9c',x,45,78,47);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x,40);
      ctx.lineTo(x+78,40);
      ctx.lineTo(x+78,76-contour.at(-1)*0.25);
      for(let j=contour.length-1;j>=0;j--) {
        ctx.lineTo(x+j*7.8,76-contour[j]*0.25);
      }
      ctx.closePath();
      ctx.clip();
      tinted(ctx,'water17','#babcbd',x,45,78,46);
      tinted(ctx,'water'+waterFrame,'#a2a6a8',x,37,78,42);
      ctx.restore();
      tinted(ctx,'waterBase',trim,x,84,65,11,[0,46,64,34]);
      ctx.save();
      ctx.translate(x+64,85);
      ctx.transform(1,-0.52,0,1,0,0);
      tinted(ctx,'waterBase',trim,0,0,14,9,[1,55,62,22]);
      ctx.restore();
    },
    laser(ctx,i) {
      part(ctx,'laser0',43,34,78,68);
      if(i===0) spin(ctx,'laser1',89,40,10,53,-Math.PI/2);
      if(i===3) part(ctx,'laser1',109,47,11,47);
      spin(ctx,'laserArrow',71,73,33,32,[-Math.PI/2,Math.PI/2,Math.PI,0][i]);
    },
    fan(ctx, i, { base, colours, style }) {
      const palette=fanPalette[i];
      const colour=colours[palette];
      const housing='fan'+[0,25,13,22][i];
      if(i===0) {
        tinted(ctx,'fan17',colour,68,92,19,14,[27,13,26,25]);
      }
      if(i===2) {
        metalFace(ctx,[[36,48],[53,32],[60,32],[42,49],[42,99],[36,99]],'#696a69');
        metalFace(ctx,[[39,48],[56,33],[58,33],[41,49],[41,98],[39,98]],'#959695');
      }
      if(style>=9) base(ctx,palette);
      else tinted(ctx,housing,colour,43,34,78,68);
      if(i===0) {
        metalFace(ctx,[[42,51],[54,36],[117,34],[121,38],[120,45],[102,56],[42,56]],'#676866');
        tinted(ctx,'fan17','#a0a19e',42,34,79,23,[0,0,80,52]);
      } else {
        tinted(ctx,'fan17',colour,68,29,21,12,[27,13,26,25]);
      }
      if(i===1) {
        // The left end cap wraps around the corner of the front lip.
        metalFace(ctx,[[39,94],[44,92],[46,94],[46,101],[39,101]],'#626360');
        metalFace(ctx,[[40,96],[44,94],[44,98],[40,99]],'#8b8c89');
        metalFace(ctx,[[43,94],[102,94],[121,81],[121,87],[103,101],[43,101]],'#686967');
        metalFace(ctx,[[44,96],[103,96],[120,84],[120,86],[103,99],[44,99]],'#999a98');
        region(ctx,'fan23',0,60,62,20,46,96,53,4);
      }
      if(i===3) {
        const rightFace=[[101,49],[121,34],[121,86],[101,102]];
        ctx.save();
        trace(ctx,rightFace);
        ctx.clip();
        ctx.fillStyle='#595a59';
        ctx.fillRect(99,32,24,73);
        part(ctx,'fan3',101,34,20,68);
        ctx.restore();
      }
    },
    tele(ctx, i, { base }) {
      const dir=Math.floor(i/2), colour=i%2;
      const ring='tele'+(1+colour), strip='tele'+(3+colour);
      if(dir===3) {
        ctx.beginPath();
        ctx.ellipse(117,66,12,21,0,0,Math.PI*2);
        ctx.fillStyle=colour?'rgba(255,174,40,.26)':'rgba(121,181,126,.28)';
        ctx.fill();
        base(ctx,0);
        ctx.save();
        ctx.translate(115,66);
        ctx.transform(1,0,0.05,1,0,0);
        ctx.rotate(-Math.PI/2);
        region(ctx,ring,0,48,80,32,-25,-5,50,10);
        ctx.restore();
        part(ctx,strip,92,57,10,39);
        return;
      }
      const xy=[[87,44],[75,99],[48,71]][dir];
      if(dir===2) {
        ctx.save();
        ctx.globalAlpha=.45;
        spin(ctx,ring,xy[0]+3,xy[1],53,28,Math.PI/2);
        ctx.restore();
      } else spin(ctx,ring,xy[0],xy[1],64,43,dir===1?Math.PI:0);
      base(ctx,0);
      if(dir===0) {
        region(ctx,ring,0,45,80,35,54,37,59,10);
        spin(ctx,strip,74,56,9,41,Math.PI/2);
      } else if(dir===1) spin(ctx,strip,73,94,8,40,Math.PI/2);
      else part(ctx,strip,46,56,10,39);
    },
    checkpoint(ctx, i, { colours, frame }) {
      tinted(ctx,'checkpoint'+frame('checkpoint'),colours[i],76,16,38,32);
      part(ctx,'checkpoint6',56,6,30,64);
    },
    spawn(ctx) {
      part(ctx,'spawn0',41,14,79,88);
    },
    exit(ctx) {
      part(ctx,'end0',81,-8,40,64);
      part(ctx,'end6',40,14,80,87);
      for(let gem=0;gem<3;gem++) part(ctx,'end4',54+gem*13,67,16,17);
    },
    click(ctx) {
      part(ctx,'click0',43,34,78,68);
      part(ctx,'click2',45,49,75,50);
    },
    teamSpawn(ctx, team, { teamCube }) {
      ctx.drawImage(teamCube, 43, 34, 78, 68);
      part(ctx, "teamNumber" + team, 61, 55, 23, 35);
    },
    triggerButton(ctx, palette, { base }) {
      base(ctx, palette);
      part(ctx, 'triggerButton0', 43, 34, 78, 68);
      part(ctx, 'triggerButton1', 60, 32, 52, 19);
      part(ctx, 'triggerButton2', 64, 26, 44, 19);
    },
    triggerBlock(ctx, palette, { base }) {
      base(ctx, palette);
      part(ctx, 'triggerBlock1', 43, 34, 78, 68);
    },
    cloud(ctx, _, { frame }) {
      const phase=frame('cloud');
      const key='cloud'+phase;
      const edgeShift=[0,0.8,1.5,1.7,1.2,0.5][phase];
      ctx.save();
      ctx.transform(1,-0.72,0,1,103,46);
      ctx.filter='brightness(0.90)';
      part(ctx,key,-3,-2,17+edgeShift,59);
      ctx.restore();

      ctx.save();
      ctx.transform(1,0,-0.72,1,54,31);
      ctx.filter='brightness(1.10)';
      part(ctx,key,0,-edgeShift,63,20+edgeShift);
      ctx.restore();

      part(ctx,key,41,43,67,60);
    }
  };
  return { has, onLoad, animationGroup, frameKey, draw };
})();
