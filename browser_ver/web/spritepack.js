// "Descargar los 386": gets the art for the whole dex (gen 1-3, shinies and
// gallery thumbnails) without going through a ZIP and the Files app.
//
// Nothing is bundled with or hosted by this site: on that button press, and
// only then, the player's browser downloads the two packs that the
// ShadowEnemyx/TamaPoke project publishes for its own installer, and keeps
// them in the same IndexedDB store the file picker fills. The art is from
// PMD SpriteCollab (CC BY-NC). The commit is pinned so the packs can't
// change under us.
const PACK_BASE = "https://raw.githubusercontent.com/ShadowEnemyx/TamaPoke/b91a02ed1e1188ba815beaec1fd7e31cbc2fc7d5/web/";
const PACKS = [
  { file: "sprites.pak", size: 69976578 },              // 1-251
  { file: "sprites-gen3-update.pak", size: 40053455 },  // 252-386 + every thumbnail
];
const PACK_TOTAL = PACKS.reduce((s, p) => s + p.size, 0);

// TPAK: "TPAK" | count:u16 | count x { nameLen:u8, name, size:u32 } | data
async function importPack(blob) {
  const head = new DataView(await blob.slice(0, 65536).arrayBuffer());
  if (head.getUint32(0) !== 0x5450414b) throw new Error("bad pack");
  const count = head.getUint16(4, true);
  const list = [];
  let p = 6;
  for (let i = 0; i < count; i++) {
    const len = head.getUint8(p++);
    let name = "";
    for (let k = 0; k < len; k++) name += String.fromCharCode(head.getUint8(p++));
    list.push({ name: name.split("/").pop(), size: head.getUint32(p, true) });
    p += 4;
  }
  if (p + list.reduce((s, f) => s + f.size, 0) !== blob.size) throw new Error("truncated pack");
  let done = 0;
  for (let i = 0; i < list.length; i += 40) {   // in batches, to go easy on memory
    const files = list.slice(i, i + 40).map((f) => {
      const part = blob.slice(p, p + f.size);
      p += f.size;
      return { name: f.name, arrayBuffer: () => part.arrayBuffer() };
    });
    done += await importSpriteFiles(files);
  }
  return done;
}

async function downloadPack(file, onBytes) {
  const res = await fetch(PACK_BASE + file, { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const reader = res.body.getReader(), chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return new Blob(chunks);
}

{
  const btn = document.getElementById("packLoad");
  const idleText = btn.textContent;
  let busy = false;
  btn.addEventListener("click", async () => {
    if (busy) return;
    if (!confirm("Se van a descargar unos 110 MB con los 386 Pokémon. Mejor con Wi-Fi, y sin cerrar el juego. ¿Seguimos?")) return;
    busy = true;
    let got = 0, n = 0;
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      for (const p of PACKS) {
        const blob = await downloadPack(p.file, (b) => {
          got += b;
          btn.textContent = `Descargando ${Math.min(99, Math.floor(got * 100 / PACK_TOTAL))}%`;
        });
        btn.textContent = "Guardando…";
        n += await importPack(blob);
      }
      btn.textContent = `Listo: ${n} archivos`;
    } catch (e) {
      console.error(e);
      btn.textContent = "Ha fallado, reintenta";
    }
    // Same refresh as the file picker in main.js: also after a failure, since
    // the first pack may already be in.
    spriteCache.clear();
    spriteLoading.clear();
    currentDex = 0;
    loadingDex = -1;
    await refreshThumbs();
    busy = false;
    setTimeout(() => { if (!busy) btn.textContent = idleText; }, 6000);
  });
}
