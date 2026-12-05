PDFZEN v5 - Simplify Your Documents.

TOOLS (25): PDF Text Editor, Redact, Merge, Split, Extract/Reorder, Delete Pages, Rotate, Crop, Resize Pages,
Image to PDF, Scan to PDF, Text to PDF, PDF to JPG, PDF to PNG, PDF to Text, PDF to Word, PDF to Excel,
PDF to PowerPoint, Compress, Enhance PDF, Watermark, Image Watermark, Page Numbers, Flatten, Remove Metadata.

DEPLOY (GitHub Pages): upload every file in this folder to the repository root, commit,
wait a few minutes. Settings > Pages > Deploy from branch > main / root.

INSTALL: Android/Windows/Mac Chrome: Install App button or menu > Install. iPhone: Safari > Share > Add to Home Screen.

KNOWN LIMITATIONS
- Text editing is an overlay: the original text stays inside the file. Not secure redaction.
- Added and edited text is saved as an image (not selectable).
- Compress turns pages into images (text no longer selectable).
- Crop hides content but does not delete it.
- Password-protected PDFs are not supported.
- Libraries load from cdnjs and are cached after first visit. Offline use is not yet tested.
- pdf.js 3.11.174 has a known issue (CVE-2024-4367); the app disables the affected eval feature. Upgrade is planned.
- PDF to Word keeps text only. PDF to PowerPoint makes picture slides. PDF to Excel guesses cells from position.
- Redaction rasterizes all pages. Always check the output.
- NOT BUILT: Word/Excel/PowerPoint/HTML to PDF, OCR, searchable PDF, password protect/unlock, compare, repair,
  PDF/A, deskew, sharpen, noise reduction, true in-place text editing, find and replace, cancel button.
  For Office to PDF, free LibreOffice (desktop) can export documents to PDF.

TESTING (stage 1): automated headless Chromium with a substitute newer pdf.js and small generated files.
Not tested: Windows, Android, iPhone Safari, Hindi documents, large files, installation, offline, update flow.

THIRD-PARTY: pdf-lib 1.17.1 (MIT), PDF.js 3.11.174 (Apache-2.0), JSZip 3.10.1 (MIT or GPLv3), docx 9.8.1 (MIT), PptxGenJS 4.0.1 (MIT).

V6 optional local Office conversion (Windows): install Python and LibreOffice, then run:
  python -m pip install pymupdf pdf2docx openpyxl python-pptx
  python local_convert.py "invoice.pdf" docx
  python local_convert.py "invoice.pdf" xlsx
  python local_convert.py "invoice.pdf" pptx
  python local_convert.py "invoice.docx" pdf
Outputs are saved beside the source. These are experimental, not exact-layout guarantees. XLSX extracts detected tables only; PPTX does not reconstruct all vector shapes. DOCX requires pdf2docx. Review dependency licenses before redistribution (PyMuPDF AGPL/commercial). No server is started. This CLI is separate from the GitHub Pages app and does not run on iPhone.
See V6-STATUS.txt for remaining limitations.

BUILD 3: Browser Office tools default to visual copies (PNG page images, not editable). Excel uses one sheet per PDF page; PowerPoint uses first page slide dimensions and fits other pages. Basic editable text remains optional for Word and Excel. For editable layout reconstruction use local_convert.py as described above. No browser integration of the local engine yet. Browser rendering and Office compatibility require manual testing.
