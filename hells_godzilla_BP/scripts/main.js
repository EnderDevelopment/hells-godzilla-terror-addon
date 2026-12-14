import { world, system, EntityDamageCause } from "@minecraft/server";

const GODZILLA_ID = "hellgods:hells_godzilla";
const SCREAMER_TIMERS = new Map(); // playerId -> tick counter

// --- Analog horror: distorted static messages ---
const TAPE_MESSAGES = [
  "§4[SIGNAL CORRUPTED]... it sees you...",
  "§4[REC 03:12 AM] The specimen broke containment. It is walking toward the light.",
  "§8▓▒░ STATIC ░▒▓ ...do not look at its eyes... ▓▒░",
  "§4EMERGENCY BROADCAST: SHELTER. STAY LOW. DO NOT RUN ON OPEN GROUND.",
  "§7[HISS] ...it hears your footsteps. It always hears them.",
  "§4[SIGNAL LOST] ...the tall one... the thin one... it was not always like this..."
];

function getRandomMessage() {
  return TAPE_MESSAGES[Math.floor(Math.random() * TAPE_MESSAGES.length)];
}

// --- Screamers: random terror sound events near a player ---
function playScreamer(player) {
  const sounds = ["mob.ghast.scream", "mob.wither.spawn", "mob.enderdragon.growl", "random.explode"];
  const sound = sounds[Math.floor(Math.random() * sounds.length)];
  try {
    player.playSound(sound, { volume: 3.0, pitch: 0.5 + Math.random() * 0.4 });
  } catch (e) { /* player may have left */ }
  // Creepy overlay message (the "screamer" flash)
  player.onScreenDisplay.setActionBar("§4▓▒░ IT IS BEHIND YOU ░▒▓");
}

function playWhispers(player) {
  try {
    player.playSound("ambient.cave", { volume: 2.0, pitch: 0.6 + Math.random() * 0.5 });
  } catch (e) { /* ignore */ }
}

// --- Godzilla pursuits a player: chase effects ---
function chaseTick(player, godzilla) {
  const dist = player.location && godzilla.location
    ? Math.sqrt(
        Math.pow(player.location.x - godzilla.location.x, 2) +
        Math.pow(player.location.y - godzilla.location.y, 2) +
        Math.pow(player.location.z - godzilla.location.z, 2)
      )
    : Infinity;

  if (dist < 60) {
    // Terror heartbeat sound that gets faster as it closes in
    try {
      player.playSound("note.bd", { volume: Math.max(0.3, 1.6 - dist / 40), pitch: 0.5 });
    } catch (e) { /* ignore */ }
    player.onScreenDisplay.setActionBar(
      `§4☣ HELL'S GODZILLA IS ${Math.floor(dist)}m AWAY ☣ §8do not run on open ground`
    );
  }
}

// --- Godzilla stomp shockwave: area damage when it walks near players ---
function stompShockwave(godzilla) {
  const dimension = godzilla.dimension;
  if (!dimension) return;
  const players = world.getPlayers();
  for (const p of players) {
    if (!p.location || !godzilla.location) continue;
    const dx = p.location.x - godzilla.location.x;
    const dy = p.location.y - godzilla.location.y;
    const dz = p.location.z - godzilla.location.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 6) {
      system.run(() => {
        try {
          p.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: godzilla });
          p.applyKnockback(dx / d || 0, dz / d || 0, 1.5, 0.6);
        } catch (e) { /* ignore */ }
      });
    }
  }
}

// --- Main tick loop ---
system.runInterval(() => {
  const players = world.getPlayers();

  for (const player of players) {
    // Random whisper ambience
    if (Math.random() < 0.004) playWhispers(player);

    // Random screamer event: rare, sudden loud sound + flash message
    let t = SCREAMER_TIMERS.get(player.id) ?? 0;
    t++;
    if (t > 1200 && Math.random() < 0.01) {
      playScreamer(player);
      t = 0;
    }
    SCREAMER_TIMERS.set(player.id, t);

    // Corrupted broadcast messages on the rare tick
    if (Math.random() < 0.0015) {
      player.sendMessage(getRandomMessage());
    }
  }

  // Godzilla tracking
  const dimension = world.getDimension("overworld");
  const godzillas = dimension.getEntities({ type: GODZILLA_ID });
  for (const g of godzillas) {
    // Find the closest player being pursued
    let closest = null;
    let closestDist = Infinity;
    for (const p of players) {
      if (!p.location || !g.location) continue;
      const dx = p.location.x - g.location.x;
      const dy = p.location.y - g.location.y;
      const dz = p.location.z - g.location.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < closestDist) { closestDist = d; closest = p; }
    }
    if (closest && closestDist < 80) chaseTick(closest, g);

    // Occasional stomp shockwave
    if (Math.random() < 0.02) stompShockwave(g);
  }
}, 20);

// --- Scare: when the Godzilla spawns, broadcast a terror signal ---
world.afterEvents.entitySpawn.subscribe((event) => {
  const e = event.entity;
  if (!e || e.typeId !== GODZILLA_ID) return;
  system.run(() => {
    for (const p of world.getPlayers()) {
      p.sendMessage("§4▓▒░ SIGNAL INTERFERENCE ░▒▓ §8something very large has entered the world...");
      try {
        p.playSound("mob.wither.spawn", { volume: 1.0, pitch: 0.4 });
      } catch (err) { /* ignore */ }
    }
  });
});

// --- Scream and shockwave when the Godzilla is hit or dies ---
world.afterEvents.entityHurt.subscribe((event) => {
  const e = event.hurtEntity;
  if (!e || e.typeId !== GODZILLA_ID) return;
  system.run(() => {
    try {
      e.playSound("mob.enderdragon.growl", { volume: 3.0, pitch: 0.5 });
    } catch (err) { /* ignore */ }
  });
});

world.afterEvents.entityDie.subscribe((event) => {
  const e = event.deadEntity;
  if (!e || e.typeId !== GODZILLA_ID) return;
  system.run(() => {
    for (const p of world.getPlayers()) {
      p.sendMessage("§7[TRANSMISSION] ...specimen terminated. ...but they never send only one.");
      try {
        p.playSound("random.explode", { volume: 2.0, pitch: 0.6 });
      } catch (err) { /* ignore */ }
    }
  });
});

// --- First-join horror intro ---
world.afterEvents.playerSpawn.subscribe((event) => {
  if (!event.initialSpawn) return;
  const p = event.player;
  system.runTimeout(() => {
    p.sendMessage("§4[ANOMALY ARCHIVE] Warning: the thin giant walks the surface at night. §8Do not look at its eyes. Do not stand still in the open.");
    try {
      p.playSound("ambient.cave", { volume: 1.5, pitch: 0.5 });
    } catch (err) { /* ignore */ }
  }, 100);
});
