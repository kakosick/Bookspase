function loadOcr() {
  return window.Tesseract ? Promise.resolve() : new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    s.onload = ok;
    s.onerror = () => { s.remove(); fail(new Error('offline')); };
    document.head.append(s);
  });
}
// Берём только уверенно прочитанные строки: самая крупная считается названием, следующая автором
async function readCover(image) {
  await loadOcr();
  const worker = await Tesseract.createWorker(['rus', 'eng']);
  try {
    const { data } = await worker.recognize(image);
    const size = l => l.bbox.y1 - l.bbox.y0;
    const [title = '', author = ''] = data.lines
      .filter(l => l.confidence > 60 && /\p{L}{3}/u.test(l.text))
      .sort((a, b) => size(b) - size(a))
      .map(l => l.text.trim());
    return { title, author };
  } finally { await worker.terminate(); }
}
