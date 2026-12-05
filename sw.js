const CACHE='pdfzen-v4';
const CDN='https://cdnjs.cloudflare.com/ajax/libs/';
const FILES=['./','index.html','style.css','app.js','manifest.webmanifest','icon-192.png','icon-512.png',
CDN+'pdf-lib/1.17.1/pdf-lib.min.js',CDN+'pdf.js/3.11.174/pdf.min.js',CDN+'pdf.js/3.11.174/pdf.worker.min.js',CDN+'jszip/3.10.1/jszip.min.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==CACHE).map(n=>caches.delete(n))))));
self.addEventListener('fetch',e=>{if(e.request.method==='GET')e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))});
