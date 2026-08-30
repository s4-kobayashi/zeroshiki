/**
 * Loads assets/manifest.json and every image it references, with progress.
 *
 * The standalone build (tools/build_standalone.py) defines `window.__INLINE_ASSETS`
 * with the manifest already parsed and every image as a data: URI. When that is
 * present nothing is fetched, so the single-file build runs straight from file://
 * where fetch() of a sibling file is blocked.
 */
const INLINE = (typeof globalThis !== 'undefined' && globalThis.__INLINE_ASSETS) || null;

export async function loadAssets(onProgress = () => {}) {
  const manifest = INLINE
    ? INLINE.manifest
    : await fetch('assets/manifest.json').then((r) => {
      if (!r.ok) throw new Error(`manifest.json ${r.status}`);
      return r.json();
    });

  const jobs = [];
  for (const [key, entry] of Object.entries(manifest)) {
    jobs.push([`sprite_${key}`, entry.sprite]);
    jobs.push([`portrait_${key}`, entry.portrait]);
    jobs.push([`cutin_${key}`, entry.cutin]);
  }

  const images = {};
  let done = 0;
  onProgress(0, jobs.length);

  await Promise.all(
    jobs.map(([name, url]) =>
      new Promise((resolve, reject) => {
        const src = INLINE ? (INLINE.files[url] || url) : url;
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          images[name] = img;
          onProgress(++done, jobs.length);
          resolve();
        };
        img.onerror = () => reject(new Error(`failed to load ${url}`));
        img.src = src;
      })
    )
  );

  return { manifest, images };
}
