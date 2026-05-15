import { useState, useEffect, useRef, useCallback } from "react";

const MAP_W = 600, MAP_H = 600;
const PLAYER_R = 12, ENEMY_R = 11, BULLET_R = 4, LOOT_R = 8;
const PLAYER_SPEED = 3, BULLET_SPEED = 8, ENEMY_SPEED = 0.7;
const MAX_HP = 100, ENEMY_HP = 40;
const ZONE_SHRINK_INTERVAL = 8000;

function rand(a, b) { return Math.random() * (b - a) + a; }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

function initEnemies(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: i, x: rand(50, MAP_W - 50), y: rand(50, MAP_H - 50),
    hp: ENEMY_HP, alive: true, vx: 0, vy: 0,
    shootCd: rand(60, 120), name: ["Wolf","Shark","Eagle","Viper","Ghost","Reaper"][i % 6]
  }));
}

function initLoots(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: i, x: rand(40, MAP_W - 40), y: rand(40, MAP_H - 40),
    type: ["ammo","medkit","armor","gun"][Math.floor(Math.random()*4)], picked: false
  }));
}

const LOOT_COLOR = { ammo: "#f39c12", medkit: "#e74c3c", armor: "#3498db", gun: "#9b59b6" };
const LOOT_ICON = { ammo: "🔶", medkit: "💊", armor: "🛡", gun: "🔫" };

export default function BattleRoyale() {
  const [phase, setPhase] = useState("menu"); // menu, playing, dead, win
  const stateRef = useRef(null);
  const canvasRef = useRef(null);
  const keysRef = useRef({});
  const animRef = useRef(null);
  const [ui, setUi] = useState({ hp: 100, ammo: 30, armor: 0, kills: 0, alive: 10, zone: 100, msg: "", gun: "Pistol" });

  function startGame() {
    stateRef.current = {
      player: { x: MAP_W / 2, y: MAP_H / 2, hp: MAX_HP, armor: 0, ammo: 30, kills: 0, gun: "Pistol", shootCd: 0 },
      enemies: initEnemies(9),
      bullets: [],
      eBullets: [],
      loots: initLoots(14),
      zone: { cx: MAP_W / 2, cy: MAP_H / 2, r: MAP_W * 0.48 },
      targetZone: { cx: MAP_W / 2, cy: MAP_H / 2, r: MAP_W * 0.48 },
      zonePhase: 0,
      zoneTimer: ZONE_SHRINK_INTERVAL,
      msg: "BATTLE ROYALE STARTED!", msgTimer: 120,
      mouse: { x: MAP_W / 2, y: MAP_H / 2 },
      tick: 0,
    };
    setPhase("playing");
  }

  useEffect(() => {
    if (phase !== "playing") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const onKey = e => { keysRef.current[e.code] = e.type === "keydown"; e.preventDefault(); };
    const onMouse = e => {
      const r = canvas.getBoundingClientRect();
      if (stateRef.current) stateRef.current.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onClick = e => {
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const s = stateRef.current; if (!s) return;
      if (s.player.ammo <= 0) { s.msg = "OUT OF AMMO!"; s.msgTimer = 60; return; }
      if (s.player.shootCd > 0) return;
      const ang = Math.atan2(my - s.player.y, mx - s.player.x);
      s.bullets.push({ x: s.player.x, y: s.player.y, vx: Math.cos(ang) * BULLET_SPEED, vy: Math.sin(ang) * BULLET_SPEED, id: Math.random() });
      s.player.ammo--;
      s.player.shootCd = s.player.gun === "Rifle" ? 8 : s.player.gun === "Shotgun" ? 30 : 18;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    canvas.addEventListener("mousemove", onMouse);
    canvas.addEventListener("click", onClick);

    function loop() {
      const s = stateRef.current; if (!s) return;
      const p = s.player;
      s.tick++;

      // Movement
      let dx = 0, dy = 0;
      if (keysRef.current["KeyW"] || keysRef.current["ArrowUp"]) dy -= 1;
      if (keysRef.current["KeyS"] || keysRef.current["ArrowDown"]) dy += 1;
      if (keysRef.current["KeyA"] || keysRef.current["ArrowLeft"]) dx -= 1;
      if (keysRef.current["KeyD"] || keysRef.current["ArrowRight"]) dx += 1;
      if (dx && dy) { dx *= 0.707; dy *= 0.707; }
      p.x = Math.max(PLAYER_R, Math.min(MAP_W - PLAYER_R, p.x + dx * PLAYER_SPEED));
      p.y = Math.max(PLAYER_R, Math.min(MAP_H - PLAYER_R, p.y + dy * PLAYER_SPEED));
      if (p.shootCd > 0) p.shootCd--;

      // Zone
      s.zoneTimer--;
      if (s.zoneTimer <= 0) {
        s.zonePhase++;
        const shrink = 0.65;
        s.targetZone = {
          cx: rand(MAP_W * 0.25, MAP_W * 0.75),
          cy: rand(MAP_H * 0.25, MAP_H * 0.75),
          r: Math.max(60, s.zone.r * shrink)
        };
        s.zoneTimer = ZONE_SHRINK_INTERVAL;
        s.msg = "⚠ ZONE SHRINKING!"; s.msgTimer = 100;
      }
      // Lerp zone
      s.zone.cx += (s.targetZone.cx - s.zone.cx) * 0.003;
      s.zone.cy += (s.targetZone.cy - s.zone.cy) * 0.003;
      s.zone.r += (s.targetZone.r - s.zone.r) * 0.003;

      // Zone damage
      if (dist(p, { x: s.zone.cx, y: s.zone.cy }) > s.zone.r) {
        if (s.tick % 30 === 0) { p.hp -= 3; }
      }

      // Loot pickup
      s.loots.forEach(l => {
        if (!l.picked && dist(p, l) < PLAYER_R + LOOT_R) {
          l.picked = true;
          if (l.type === "ammo") { p.ammo = Math.min(60, p.ammo + 20); s.msg = "+20 Ammo"; }
          if (l.type === "medkit") { p.hp = Math.min(MAX_HP, p.hp + 35); s.msg = "+35 HP 💊"; }
          if (l.type === "armor") { p.armor = Math.min(50, p.armor + 25); s.msg = "+Armor 🛡"; }
          if (l.type === "gun") {
            const guns = ["Rifle", "Shotgun", "SMG"];
            p.gun = guns[Math.floor(Math.random() * guns.length)];
            p.ammo = Math.min(60, p.ammo + 15);
            s.msg = `Got ${p.gun}! 🔫`;
          }
          s.msgTimer = 80;
        }
      });

      // Bullets
      s.bullets = s.bullets.filter(b => {
        b.x += b.vx; b.y += b.vy;
        if (b.x < 0 || b.x > MAP_W || b.y < 0 || b.y > MAP_H) return false;
        let hit = false;
        s.enemies.forEach(e => {
          if (!e.alive) return;
          if (dist(b, e) < ENEMY_R + BULLET_R) {
            e.hp -= 20 + (p.gun === "Rifle" ? 15 : p.gun === "Shotgun" ? 25 : 5);
            hit = true;
            if (e.hp <= 0) { e.alive = false; p.kills++; s.msg = `☠ ${e.name} eliminated!`; s.msgTimer = 90; }
          }
        });
        return !hit;
      });

      // Enemy AI
      s.enemies.forEach(e => {
        if (!e.alive) return;
        const d = dist(e, p);
        if (d < 200) {
          const ang = Math.atan2(p.y - e.y, p.x - e.x);
          e.vx = Math.cos(ang) * ENEMY_SPEED;
          e.vy = Math.sin(ang) * ENEMY_SPEED;
          // Shoot
          e.shootCd--;
          if (e.shootCd <= 0 && d < 160) {
            const spread = (Math.random() - 0.5) * 0.3;
            s.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(ang + spread) * 5, vy: Math.sin(ang + spread) * 5, id: Math.random() });
            e.shootCd = rand(50, 100);
          }
        } else {
          e.vx *= 0.9; e.vy *= 0.9;
        }
        // Zone push
        if (dist(e, { x: s.zone.cx, y: s.zone.cy }) > s.zone.r - 10) {
          const a = Math.atan2(s.zone.cy - e.y, s.zone.cx - e.x);
          e.vx += Math.cos(a) * 0.5; e.vy += Math.sin(a) * 0.5;
        }
        e.x = Math.max(ENEMY_R, Math.min(MAP_W - ENEMY_R, e.x + e.vx));
        e.y = Math.max(ENEMY_R, Math.min(MAP_H - ENEMY_R, e.y + e.vy));
        if (s.tick % 40 === 0 && dist(e, { x: s.zone.cx, y: s.zone.cy }) > s.zone.r) e.hp -= 2;
        if (e.hp <= 0) e.alive = false;
      });

      // Enemy bullets
      s.eBullets = s.eBullets.filter(b => {
        b.x += b.vx; b.y += b.vy;
        if (b.x < 0 || b.x > MAP_W || b.y < 0 || b.y > MAP_H) return false;
        if (dist(b, p) < PLAYER_R + BULLET_R) {
          const dmg = Math.max(0, 12 - p.armor * 0.2);
          p.hp -= dmg; p.armor = Math.max(0, p.armor - 2);
          return false;
        }
        return true;
      });

      if (s.msgTimer > 0) s.msgTimer--;

      const aliveEnemies = s.enemies.filter(e => e.alive).length;

      // Draw
      ctx.clearRect(0, 0, MAP_W, MAP_H);

      // Background
      ctx.fillStyle = "#1a3a1a";
      ctx.fillRect(0, 0, MAP_W, MAP_H);

      // Grid
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      ctx.lineWidth = 1;
      for (let i = 0; i < MAP_W; i += 40) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, MAP_H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(MAP_W, i); ctx.stroke();
      }

      // Trees/bushes decoration
      [[80,80],[200,150],[400,80],[520,200],[100,400],[300,500],[500,450],[150,300],[450,350]].forEach(([tx,ty]) => {
        ctx.fillStyle = "#145214";
        ctx.beginPath(); ctx.arc(tx, ty, 18, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = "#1a6b1a";
        ctx.beginPath(); ctx.arc(tx-4, ty-4, 12, 0, Math.PI*2); ctx.fill();
      });

      // Zone safe area
      ctx.save();
      ctx.strokeStyle = "#00aaff";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(s.zone.cx, s.zone.cy, s.zone.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Zone danger overlay
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, MAP_W, MAP_H);
      ctx.arc(s.zone.cx, s.zone.cy, s.zone.r, 0, Math.PI * 2, true);
      ctx.fillStyle = "rgba(0,100,200,0.18)";
      ctx.fill();
      ctx.restore();

      // Loots
      s.loots.filter(l => !l.picked).forEach(l => {
        ctx.fillStyle = LOOT_COLOR[l.type];
        ctx.beginPath(); ctx.arc(l.x, l.y, LOOT_R, 0, Math.PI * 2); ctx.fill();
        ctx.font = "11px sans-serif";
        ctx.fillText(LOOT_ICON[l.type], l.x - 6, l.y + 4);
      });

      // Enemy bullets
      s.eBullets.forEach(b => {
        ctx.fillStyle = "#ff6600";
        ctx.beginPath(); ctx.arc(b.x, b.y, 3, 0, Math.PI * 2); ctx.fill();
      });

      // Player bullets
      s.bullets.forEach(b => {
        ctx.fillStyle = "#ffff00";
        ctx.beginPath(); ctx.arc(b.x, b.y, BULLET_R, 0, Math.PI * 2); ctx.fill();
      });

      // Enemies
      s.enemies.filter(e => e.alive).forEach(e => {
        // Shadow
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath(); ctx.ellipse(e.x, e.y + ENEMY_R, ENEMY_R, 5, 0, 0, Math.PI * 2); ctx.fill();
        // Body
        ctx.fillStyle = "#c0392b";
        ctx.beginPath(); ctx.arc(e.x, e.y, ENEMY_R, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#7b241c";
        ctx.lineWidth = 2;
        ctx.stroke();
        // HP bar
        ctx.fillStyle = "#333";
        ctx.fillRect(e.x - 15, e.y - 20, 30, 4);
        ctx.fillStyle = "#e74c3c";
        ctx.fillRect(e.x - 15, e.y - 20, 30 * (e.hp / ENEMY_HP), 4);
        // Name
        ctx.fillStyle = "#fff";
        ctx.font = "9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(e.name, e.x, e.y - 23);
      });

      // Player
      const ang = Math.atan2(s.mouse.y - p.y, s.mouse.x - p.x);
      // Shadow
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y + PLAYER_R, PLAYER_R, 5, 0, 0, Math.PI * 2); ctx.fill();
      // Body
      ctx.fillStyle = p.hp > 50 ? "#2ecc71" : p.hp > 25 ? "#f39c12" : "#e74c3c";
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#27ae60";
      ctx.lineWidth = 2; ctx.stroke();
      // Gun direction
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(ang) * PLAYER_R, p.y + Math.sin(ang) * PLAYER_R);
      ctx.lineTo(p.x + Math.cos(ang) * (PLAYER_R + 12), p.y + Math.sin(ang) * (PLAYER_R + 12));
      ctx.stroke();
      // YOU label
      ctx.fillStyle = "#fff";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("YOU", p.x, p.y - 16);

      // Message
      if (s.msgTimer > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, s.msgTimer / 30);
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.roundRect(MAP_W / 2 - 120, 8, 240, 28, 6);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 14px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(s.msg, MAP_W / 2, 27);
        ctx.restore();
      }

      // Minimap
      const mm = 90, mmx = MAP_W - mm - 8, mmy = 8;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(mmx, mmy, mm, mm);
      ctx.strokeStyle = "#555"; ctx.lineWidth = 1;
      ctx.strokeRect(mmx, mmy, mm, mm);
      // Zone on minimap
      ctx.strokeStyle = "#00aaff"; ctx.lineWidth = 1;
      ctx.setLineDash([3,3]);
      ctx.beginPath();
      ctx.arc(mmx + s.zone.cx/MAP_W*mm, mmy + s.zone.cy/MAP_H*mm, s.zone.r/MAP_W*mm, 0, Math.PI*2);
      ctx.stroke(); ctx.setLineDash([]);
      // Enemies on minimap
      s.enemies.filter(e=>e.alive).forEach(e => {
        ctx.fillStyle = "#e74c3c";
        ctx.fillRect(mmx + e.x/MAP_W*mm - 1.5, mmy + e.y/MAP_H*mm - 1.5, 3, 3);
      });
      // Loots on minimap
      s.loots.filter(l=>!l.picked).forEach(l => {
        ctx.fillStyle = LOOT_COLOR[l.type];
        ctx.fillRect(mmx + l.x/MAP_W*mm - 1, mmy + l.y/MAP_H*mm - 1, 2, 2);
      });
      // Player on minimap
      ctx.fillStyle = "#2ecc71";
      ctx.beginPath();
      ctx.arc(mmx + p.x/MAP_W*mm, mmy + p.y/MAP_H*mm, 3, 0, Math.PI*2);
      ctx.fill();

      ctx.textAlign = "left";

      setUi({ hp: Math.max(0, Math.round(p.hp)), ammo: p.ammo, armor: Math.round(p.armor), kills: p.kills, alive: aliveEnemies + 1, zone: Math.round(s.zone.r), msg: s.msg, gun: p.gun });

      if (p.hp <= 0) { setPhase("dead"); return; }
      if (aliveEnemies === 0) { setPhase("win"); return; }

      animRef.current = requestAnimationFrame(loop);
    }

    animRef.current = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(animRef.current);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      canvas.removeEventListener("mousemove", onMouse);
      canvas.removeEventListener("click", onClick);
    };
  }, [phase]);

  if (phase === "menu") return (
    <div style={{minHeight:"100vh",background:"linear-gradient(135deg,#0a0a0a,#1a1a0a,#0a1a0a)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif",color:"#fff"}}>
      <div style={{fontSize:"52px",marginBottom:"8px"}}>🔫</div>
      <h1 style={{fontSize:"42px",margin:"0 0 4px",color:"#f39c12",textShadow:"0 0 20px #f39c12",letterSpacing:"4px"}}>BATTLE ROYALE</h1>
      <p style={{color:"#aaa",margin:"0 0 30px",letterSpacing:"2px"}}>FREE FIRE INSPIRED</p>
      <div style={{background:"rgba(255,255,255,0.05)",border:"1px solid #333",borderRadius:"12px",padding:"20px 32px",marginBottom:"28px",maxWidth:"320px",lineHeight:"2"}}>
        <div>🖱 <b>Click</b> to shoot</div>
        <div>⌨ <b>WASD / Arrows</b> to move</div>
        <div>💊 Walk over loot to pick up</div>
        <div>⚠ Stay inside the <span style={{color:"#00aaff"}}>blue zone</span></div>
        <div>☠ Eliminate all enemies to win</div>
      </div>
      <button onClick={startGame} style={{background:"linear-gradient(135deg,#f39c12,#e67e22)",color:"#000",fontWeight:"bold",fontSize:"20px",padding:"14px 48px",borderRadius:"30px",border:"none",cursor:"pointer",letterSpacing:"2px",boxShadow:"0 8px 30px rgba(243,156,18,0.5)"}}>
        ▶ PLAY NOW
      </button>
    </div>
  );

  if (phase === "dead") return (
    <div style={{minHeight:"100vh",background:"linear-gradient(135deg,#1a0000,#0a0000)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif",color:"#fff"}}>
      <div style={{fontSize:"64px"}}>💀</div>
      <h1 style={{fontSize:"48px",color:"#e74c3c",margin:"8px 0",textShadow:"0 0 20px #e74c3c"}}>ELIMINATED</h1>
      <p style={{color:"#aaa",fontSize:"20px"}}>Kills: <b style={{color:"#f39c12"}}>{ui.kills}</b></p>
      <button onClick={startGame} style={{marginTop:"24px",background:"#e74c3c",color:"#fff",fontWeight:"bold",fontSize:"18px",padding:"12px 40px",borderRadius:"25px",border:"none",cursor:"pointer"}}>🔄 RESPAWN</button>
    </div>
  );

  if (phase === "win") return (
    <div style={{minHeight:"100vh",background:"linear-gradient(135deg,#001a00,#0a1a00)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif",color:"#fff"}}>
      <div style={{fontSize:"64px"}}>🏆</div>
      <h1 style={{fontSize:"42px",color:"#f1c40f",margin:"8px 0",textShadow:"0 0 30px #f1c40f"}}>BOOYAH!</h1>
      <p style={{color:"#2ecc71",fontSize:"20px"}}>You are the last one standing!</p>
      <p style={{color:"#aaa",fontSize:"18px"}}>Kills: <b style={{color:"#f39c12"}}>{ui.kills}</b></p>
      <button onClick={startGame} style={{marginTop:"24px",background:"linear-gradient(135deg,#f1c40f,#f39c12)",color:"#000",fontWeight:"bold",fontSize:"18px",padding:"12px 40px",borderRadius:"25px",border:"none",cursor:"pointer"}}>🔄 PLAY AGAIN</button>
    </div>
  );

  return (
    <div style={{minHeight:"100vh",background:"#111",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif",userSelect:"none"}}>
      <div style={{position:"relative"}}>
        <canvas ref={canvasRef} width={MAP_W} height={MAP_H} style={{display:"block",cursor:"crosshair",border:"2px solid #333",borderRadius:"4px"}}/>
        {/* HUD */}
        <div style={{position:"absolute",bottom:8,left:8,display:"flex",gap:"10px",alignItems:"flex-end"}}>
          {/* HP */}
          <div style={{background:"rgba(0,0,0,0.7)",borderRadius:"8px",padding:"6px 12px",minWidth:"100px"}}>
            <div style={{color:"#aaa",fontSize:"10px",marginBottom:"3px"}}>❤ HEALTH</div>
            <div style={{background:"#333",borderRadius:"4px",height:"8px",width:"100px"}}>
              <div style={{background:ui.hp>50?"#2ecc71":ui.hp>25?"#f39c12":"#e74c3c",height:"8px",borderRadius:"4px",width:`${ui.hp}%`,transition:"width 0.2s"}}/>
            </div>
            <div style={{color:"#fff",fontSize:"13px",fontWeight:"bold",marginTop:"2px"}}>{ui.hp}/100</div>
          </div>
          {/* Armor */}
          <div style={{background:"rgba(0,0,0,0.7)",borderRadius:"8px",padding:"6px 12px",minWidth:"80px"}}>
            <div style={{color:"#aaa",fontSize:"10px",marginBottom:"3px"}}>🛡 ARMOR</div>
            <div style={{color:"#3498db",fontSize:"16px",fontWeight:"bold"}}>{ui.armor}</div>
          </div>
          {/* Ammo */}
          <div style={{background:"rgba(0,0,0,0.7)",borderRadius:"8px",padding:"6px 12px",minWidth:"80px"}}>
            <div style={{color:"#aaa",fontSize:"10px",marginBottom:"3px"}}>🔫 {ui.gun}</div>
            <div style={{color:"#f39c12",fontSize:"16px",fontWeight:"bold"}}>{ui.ammo} <span style={{fontSize:"11px",color:"#888"}}>ammo</span></div>
          </div>
        </div>
        {/* Top HUD */}
        <div style={{position:"absolute",top:8,left:8,display:"flex",gap:"10px"}}>
          <div style={{background:"rgba(0,0,0,0.7)",borderRadius:"8px",padding:"5px 12px",color:"#e74c3c",fontWeight:"bold",fontSize:"13px"}}>
            ☠ KILLS: {ui.kills}
          </div>
          <div style={{background:"rgba(0,0,0,0.7)",borderRadius:"8px",padding:"5px 12px",color:"#fff",fontWeight:"bold",fontSize:"13px"}}>
            👥 ALIVE: {ui.alive}
          </div>
        </div>
      </div>
      <div style={{color:"#555",fontSize:"12px",marginTop:"8px"}}>WASD/Arrows = Move • Click = Shoot • Walk over items to loot</div>
    </div>
  );
}
