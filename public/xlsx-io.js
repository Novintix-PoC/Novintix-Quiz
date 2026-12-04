// Excel (.xlsx) templates and import for questions. No library: a small zip writer, and a reader that uses the
// browser's own deflate (DecompressionStream). Exposes window.QXlsx.
// Question-bank template columns: Category, Difficulty, Type, Question, Option 1-6, Correct, Accepted answers, Why wrong.
// Live quiz template columns: Type, Question, Option 1-6, Correct, Accepted answers, Time limit, Points, Why wrong.
(function () {
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // ---------------------------------------------------------------- writing
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  // Zip with no compression ("stored"): valid for Excel and keeps the writer small.
  function zip(files) {
    const parts = [];
    const central = [];
    let offset = 0;
    const DATE = 0x5C21; // 1 Jan 2026
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = enc.encode(f.text);
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
      local.setUint16(8, 0, true); local.setUint16(10, 0, true); local.setUint16(12, DATE, true);
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, data);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true); cd.setUint16(12, 0, true); cd.setUint16(14, DATE, true);
      cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of all) { out.set(p, at); at += p.length; }
    return out;
  }
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const colName = (i) => { let s = ''; let n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  // Each validation: { sqref: 'B2:B1000', type: 'list'|'whole'|'textLength'|'custom', formula1, formula2, operator, title, prompt, error }
  function validationXml(v) {
    const attrs = [
      v.type ? `type="${v.type}"` : '',
      v.operator ? `operator="${v.operator}"` : '',
      'allowBlank="1" showInputMessage="1" showErrorMessage="1" errorStyle="stop"',
      `errorTitle="${esc(v.errorTitle || 'Not allowed')}" error="${esc(v.error || '')}"`,
      `promptTitle="${esc(v.title || '')}" prompt="${esc(v.prompt || '')}"`,
      `sqref="${v.sqref}"`,
    ].filter(Boolean).join(' ');
    const f2 = v.formula2 !== undefined ? `<formula2>${esc(v.formula2)}</formula2>` : '';
    return `<dataValidation ${attrs}><formula1>${esc(v.formula1)}</formula1>${f2}</dataValidation>`;
  }
  function sheetXml(rows, widths, opts = {}) {
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const views = opts.freezeHeader
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : '';
    const body = rows.map((row, r) => {
      const cells = row.map((v, c) => {
        if (v === '' || v === null || v === undefined) return '';
        const ref = colName(c) + (r + 1);
        const style = r === 0 ? ' s="1"' : '';
        if (typeof v === 'number') return `<c r="${ref}"${style}><v>${v}</v></c>`;
        return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      }).join('');
      return `<row r="${r + 1}">${cells}</row>`;
    }).join('');
    const vals = opts.validations && opts.validations.length
      ? `<dataValidations count="${opts.validations.length}">${opts.validations.map(validationXml).join('')}</dataValidations>`
      : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${views}<cols>${cols}</cols><sheetData>${body}</sheetData>${vals}</worksheet>`;
  }
  function workbook(sheets) {
    const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const files = [];
    files.push({ name: '[Content_Types].xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` });
    files.push({ name: '_rels/.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` });
    files.push({ name: 'xl/workbook.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${NS}" xmlns:r="${RNS}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` });
    files.push({ name: 'xl/_rels/workbook.xml.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` });
    files.push({ name: 'xl/styles.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>` });
    sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, text: sheetXml(s.rows, s.widths, s) }));
    return zip(files);
  }

  // ---------------------------------------------------------------- reading
  async function inflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(buf) {
    const b = new Uint8Array(buf);
    const v = new DataView(buf);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('That file is not a valid Excel (.xlsx) file.');
    const count = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true);
    const files = new Map();
    for (let n = 0; n < count; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true);
      const csize = v.getUint32(p + 20, true);
      const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
      const lho = v.getUint32(p + 42, true);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
      const start = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true);
      const raw = b.subarray(start, start + csize);
      files.set(name, method === 8 ? await inflate(raw) : raw);
      p += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }
  const colIndex = (ref) => { let n = 0; const m = /^[A-Z]+/.exec(ref); if (!m) return 0; for (const ch of m[0]) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const textOf = (el) => Array.from(el.getElementsByTagName('t')).map((t) => t.textContent).join('');
  async function readXlsx(buf) {
    const files = await unzip(buf);
    const xml = (name) => (files.get(name) ? new DOMParser().parseFromString(dec.decode(files.get(name)), 'application/xml') : null);
    const wb = xml('xl/workbook.xml');
    if (!wb) throw new Error('That Excel file has no sheets.');
    const rels = xml('xl/_rels/workbook.xml.rels');
    const target = new Map(Array.from(rels ? rels.getElementsByTagName('Relationship') : []).map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const sst = [];
    const sstDoc = xml('xl/sharedStrings.xml');
    if (sstDoc) Array.from(sstDoc.getElementsByTagName('si')).forEach((si) => sst.push(textOf(si)));
    const sheets = [];
    for (const s of Array.from(wb.getElementsByTagName('sheet'))) {
      const t = (target.get(s.getAttribute('r:id')) || '').replace(/^\/?xl\//, '');
      const doc = xml('xl/' + t);
      if (!doc) continue;
      const rows = [];
      for (const row of Array.from(doc.getElementsByTagName('row'))) {
        const r = Number(row.getAttribute('r')) - 1;
        rows[r] = rows[r] || [];
        for (const c of Array.from(row.getElementsByTagName('c'))) {
          const ci = colIndex(c.getAttribute('r') || 'A1');
          const type = c.getAttribute('t');
          const vEl = c.getElementsByTagName('v')[0];
          const v = vEl ? vEl.textContent : '';
          let val;
          if (type === 's') val = sst[Number(v)] || '';
          else if (type === 'inlineStr') { const is = c.getElementsByTagName('is')[0]; val = is ? textOf(is) : ''; }
          else if (type === 'str') val = v;
          else if (type === 'b') val = v === '1';
          else if (type === 'e') val = '';
          else val = v === '' ? '' : Number(v);
          rows[r][ci] = val;
        }
      }
      sheets.push({ name: s.getAttribute('name'), rows: Array.from(rows, (r) => r || []) });
    }
    return sheets;
  }

  // ---------------------------------------------------------------- templates
  const HELP = {
    bank: [
      'How to fill in the Questions sheet',
      'One question per row. Delete the example rows, or write over them.',
      'Category: required. Any name, for example Shortcuts or Safety.',
      'Difficulty: Easy, Medium or Hard. Leave blank for Medium.',
      'Type: Multiple choice, True / False or Type the answer.',
      'Question: the question text (up to 500 characters).',
      'Option 1 to Option 6: the choices for a multiple choice question (at least 2 filled in).',
      'Correct: for multiple choice, the number of the correct option (1 to 6). Several correct options: separate with commas, for example 1,3. For True / False, write TRUE or FALSE.',
      'Accepted answers: for Type the answer, one or more answers separated by semicolons. Write ANY to accept any answer (for opinions).',
      'Why wrong: optional. Shown to players who get the question wrong.',
      'Leave the Options, Correct and Accepted cells empty when they do not apply to the type.',
      'Save the file as .xlsx, then use Upload Excel in the question bank. Nothing is added until every row is valid.',
    ],
    live: [
      'How to fill in the Questions sheet',
      'One question per row. Delete the example rows, or write over them.',
      'Type: Multiple choice, True / False or Type the answer.',
      'Question: the question text (up to 500 characters).',
      'Option 1 to Option 6: the choices for a multiple choice question (at least 2 filled in).',
      'Correct: for multiple choice, the number of the correct option (1 to 6). Several correct options: separate with commas, for example 1,3. For True / False, write TRUE or FALSE.',
      'Accepted answers: for Type the answer, one or more answers separated by semicolons. Write ANY to accept any answer (for opinions).',
      'Time limit: seconds to answer, 5 to 240. Leave blank for 20.',
      'Points: 0 to 5000. Leave blank for 1000.',
      'Why wrong: optional. Shown to players who get the question wrong.',
      'Leave the Options, Correct and Accepted cells empty when they do not apply to the type.',
      'Save the file as .xlsx, then use Upload Excel in the quiz editor. Nothing is added until every row is valid.',
    ],
  };
  const HEADERS = {
    bank: ['Category', 'Difficulty', 'Type', 'Question', 'Option 1', 'Option 2', 'Option 3', 'Option 4', 'Option 5', 'Option 6', 'Correct', 'Accepted answers', 'Why wrong (optional)'],
    live: ['Type', 'Question', 'Option 1', 'Option 2', 'Option 3', 'Option 4', 'Option 5', 'Option 6', 'Correct', 'Accepted answers', 'Time limit (seconds)', 'Points', 'Why wrong (optional)'],
  };
  const EXAMPLES = {
    bank: [
      ['Shortcuts', 'Easy', 'Multiple choice', 'Which key copies the selection in Windows?', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z', '', '', '1', '', 'Ctrl+C copies the selection.'],
      ['Shortcuts', 'Medium', 'True / False', 'Ctrl+S saves the open file.', '', '', '', '', '', '', 'TRUE', '', ''],
      ['Shortcuts', 'Hard', 'Type the answer', 'Which key opens the Find box?', '', '', '', '', '', '', '', 'Ctrl+F; Control+F', ''],
    ],
    live: [
      ['Multiple choice', 'Which planet is the largest?', 'Earth', 'Jupiter', 'Mars', 'Venus', '', '', '2', '', 20, 1000, 'Jupiter is the largest planet.'],
      ['True / False', 'The Sun is a star.', '', '', '', '', '', '', 'TRUE', '', 15, 500, ''],
      ['Type the answer', 'What is the capital of France?', '', '', '', '', '', '', '', 'Paris', 30, 1000, ''],
    ],
  };
  const WIDTHS = {
    bank: [16, 12, 18, 48, 22, 22, 22, 22, 22, 22, 10, 28, 40],
    live: [18, 48, 22, 22, 22, 22, 22, 22, 10, 28, 18, 10, 40],
  };
  // Rules built into the template: Excel shows a dropdown or refuses a value that breaks them, as the row is typed.
  // The upload checks every row again, so the rules hold even if they are removed.
  const ROWS = 1000;
  const VALIDATIONS = {
    bank: [
      { sqref: `A2:A${ROWS}`, type: 'textLength', operator: 'between', formula1: '1', formula2: '40', title: 'Category', prompt: 'Required. Any name, up to 40 characters, e.g. Shortcuts or Safety.', error: 'The category is required and can be up to 40 characters.' },
      { sqref: `B2:B${ROWS}`, type: 'list', formula1: '"Easy,Medium,Hard"', title: 'Difficulty', prompt: 'Easy, Medium or Hard. Leave blank for Medium.', error: 'Choose Easy, Medium or Hard from the list.' },
      { sqref: `C2:C${ROWS}`, type: 'list', formula1: '"Multiple choice,True / False,Type the answer"', title: 'Type', prompt: 'Pick a question type from the list.', error: 'Choose a type from the list.' },
      { sqref: `D2:D${ROWS}`, type: 'textLength', operator: 'between', formula1: '1', formula2: '500', title: 'Question', prompt: 'Required. Up to 500 characters.', error: 'The question is required and can be up to 500 characters.' },
      { sqref: `E2:J${ROWS}`, type: 'textLength', operator: 'lessThanOrEqual', formula1: '200', title: 'Option', prompt: 'Up to 200 characters. Fill at least two options for multiple choice.', error: 'An option can be up to 200 characters.' },
      { sqref: `K2:K${ROWS}`, type: 'custom', formula1: 'OR(K2="TRUE",K2="FALSE",AND(ISNUMBER(K2),K2>=1,K2<=6,K2=INT(K2)),ISNUMBER(SEARCH(",",K2)))', title: 'Correct', prompt: 'Multiple choice: the option number (1 to 6), or several separated by commas, e.g. 1,3. True / False: TRUE or FALSE.', error: 'Correct must be an option number from 1 to 6 (or several, e.g. 1,3), or TRUE or FALSE for True / False.' },
      { sqref: `L2:L${ROWS}`, type: 'textLength', operator: 'lessThanOrEqual', formula1: '1000', title: 'Accepted answers', prompt: 'Type the answer only: separate accepted answers with semicolons, or write ANY.', error: 'Keep the accepted answers under 1000 characters.' },
      { sqref: `M2:M${ROWS}`, type: 'textLength', operator: 'lessThanOrEqual', formula1: '500', title: 'Why wrong', prompt: 'Optional. Shown to players who get the question wrong. Up to 500 characters.', error: 'This note can be up to 500 characters.' },
    ],
    live: [
      { sqref: `A2:A${ROWS}`, type: 'list', formula1: '"Multiple choice,True / False,Type the answer"', title: 'Type', prompt: 'Pick a question type from the list.', error: 'Choose a type from the list.' },
      { sqref: `B2:B${ROWS}`, type: 'textLength', operator: 'between', formula1: '1', formula2: '500', title: 'Question', prompt: 'Required. Up to 500 characters.', error: 'The question is required and can be up to 500 characters.' },
      { sqref: `C2:H${ROWS}`, type: 'textLength', operator: 'lessThanOrEqual', formula1: '200', title: 'Option', prompt: 'Up to 200 characters. Fill at least two options for multiple choice.', error: 'An option can be up to 200 characters.' },
      { sqref: `I2:I${ROWS}`, type: 'custom', formula1: 'OR(I2="TRUE",I2="FALSE",AND(ISNUMBER(I2),I2>=1,I2<=6,I2=INT(I2)),ISNUMBER(SEARCH(",",I2)))', title: 'Correct', prompt: 'Multiple choice: the option number (1 to 6), or several separated by commas, e.g. 1,3. True / False: TRUE or FALSE.', error: 'Correct must be an option number from 1 to 6 (or several, e.g. 1,3), or TRUE or FALSE for True / False.' },
      { sqref: `J2:J${ROWS}`, type: 'textLength', operator: 'lessThanOrEqual', formula1: '1000', title: 'Accepted answers', prompt: 'Type the answer only: separate accepted answers with semicolons, or write ANY.', error: 'Keep the accepted answers under 1000 characters.' },
      { sqref: `K2:K${ROWS}`, type: 'whole', operator: 'between', formula1: '5', formula2: '240', title: 'Time limit', prompt: 'Seconds to answer, 5 to 240. Leave blank for 20.', error: 'The time limit must be a whole number of seconds from 5 to 240.' },
      { sqref: `L2:L${ROWS}`, type: 'whole', operator: 'between', formula1: '0', formula2: '5000', title: 'Points', prompt: 'Points for a correct answer, 0 to 5000. Leave blank for 1000.', error: 'Points must be a whole number from 0 to 5000.' },
      { sqref: `M2:M${ROWS}`, type: 'textLength', operator: 'lessThanOrEqual', formula1: '500', title: 'Why wrong', prompt: 'Optional. Shown to players who get the question wrong. Up to 500 characters.', error: 'This note can be up to 500 characters.' },
    ],
  };
  function downloadTemplate(kind) {
    const k = kind === 'bank' ? 'bank' : 'live';
    const bytes = workbook([
      { name: 'Questions', rows: [HEADERS[k], ...EXAMPLES[k]], widths: WIDTHS[k], freezeHeader: true, validations: VALIDATIONS[k] },
      { name: 'Help', rows: HELP[k].map((line) => [line]), widths: [110] },
    ]);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = k === 'bank' ? 'question-bank-template.xlsx' : 'quiz-template.xlsx';
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---------------------------------------------------------------- import
  const TYPES = { 'multiple choice': 'mcq', mcq: 'mcq', choice: 'mcq', 'true / false': 'tf', 'true/false': 'tf', 'true false': 'tf', truefalse: 'tf', tf: 'tf', 'type the answer': 'text', 'type answer': 'text', text: 'text', open: 'text' };
  const normKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const ALIAS = {
    category: ['category', 'tag', 'topic'], difficulty: ['difficulty', 'level'], type: ['type', 'questiontype'],
    question: ['question', 'questiontext', 'text'], correct: ['correct', 'correctanswer', 'correctoption', 'correctoptions'],
    accepted: ['acceptedanswers', 'accepted', 'typedanswers'], time: ['timelimit', 'timelimitseconds', 'time', 'seconds'],
    points: ['points', 'score'], why: ['whywrong', 'whywronoptional', 'rationale', 'explanation'],
  };
  function columns(headerRow) {
    const map = {};
    headerRow.forEach((h, i) => {
      const k = normKey(h);
      const opt = /^option(\d)$/.exec(k);
      if (opt) { map['option' + opt[1]] = i; return; }
      for (const [name, list] of Object.entries(ALIAS)) {
        if (list.some((a) => k === a || k.startsWith(a)) && map[name] === undefined) map[name] = i;
      }
    });
    return map;
  }
  // Returns { questions, errors }. Nothing is returned as questions when there is any error.
  function readQuestions(buf, kind, make) {
    return readXlsx(buf).then((sheets) => {
      const errors = [];
      const sheet = sheets.find((s) => s.name.toLowerCase() === 'questions') || sheets[0];
      if (!sheet) return { questions: [], errors: ['The Excel file has no sheet with questions.'] };
      const rows = sheet.rows;
      const headerIdx = rows.findIndex((r) => r && r.some((c) => String(c || '').trim() !== ''));
      if (headerIdx < 0) return { questions: [], errors: ['The Questions sheet is empty.'] };
      const col = columns(rows[headerIdx].map((c) => String(c ?? '')));
      const missing = ['question'].concat(kind === 'bank' ? ['category'] : []).filter((k) => col[k] === undefined);
      if (missing.length) return { questions: [], errors: [`The header row needs these columns: ${missing.map((m) => m === 'question' ? 'Question' : 'Category').join(', ')}. Use the template.`] };
      const questions = [];
      for (let r = headerIdx + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const cell = (k) => {
          const i = col[k];
          if (i === undefined) return '';
          const v = row[i];
          if (v === true) return 'TRUE';
          if (v === false) return 'FALSE';
          return String(v ?? '').trim();
        };
        if (!row.some((c) => String(c ?? '').trim() !== '')) continue;
        const n = r + 1;
        const text = cell('question');
        if (!text) { errors.push(`Row ${n}: the Question is empty.`); continue; }
        if (text.length > 500) { errors.push(`Row ${n}: the question is longer than 500 characters.`); continue; }
        const typeRaw = cell('type').toLowerCase().replace(/\s+/g, ' ');
        const type = typeRaw ? TYPES[typeRaw] : 'mcq';
        if (!type) { errors.push(`Row ${n}: Type must be Multiple choice, True / False or Type the answer.`); continue; }
        const q = make(type);
        q.text = text;
        q.rationale = cell('why').slice(0, 500);
        if (kind === 'bank') {
          const category = cell('category');
          if (!category) { errors.push(`Row ${n}: the Category is empty.`); continue; }
          q.category = category.slice(0, 40);
          const d = (cell('difficulty') || 'medium').toLowerCase();
          if (!['easy', 'medium', 'hard'].includes(d)) { errors.push(`Row ${n}: Difficulty must be Easy, Medium or Hard.`); continue; }
          q.difficulty = d;
        } else {
          const time = cell('time');
          const t = time === '' ? 20 : Number(time);
          if (!Number.isInteger(t) || t < 5 || t > 240) { errors.push(`Row ${n}: Time limit must be a whole number from 5 to 240 seconds.`); continue; }
          const pts = cell('points');
          const p = pts === '' ? 1000 : Number(pts);
          if (!Number.isInteger(p) || p < 0 || p > 5000) { errors.push(`Row ${n}: Points must be a whole number from 0 to 5000.`); continue; }
          q.time = t; q.points = p;
        }
        if (type === 'mcq') {
          const opts = [];
          const optNumbers = [];
          for (let i = 1; i <= 6; i++) {
            const v = cell('option' + i);
            if (!v) continue;
            if (v.length > 200) { errors.push(`Row ${n}: Option ${i} is longer than 200 characters.`); }
            opts.push(v.slice(0, 200)); optNumbers.push(i);
          }
          if (opts.length < 2) { errors.push(`Row ${n}: a multiple choice question needs at least 2 options.`); continue; }
          const nums = cell('correct').split(/[\s,;]+/).filter(Boolean).map(Number);
          if (!nums.length || nums.some((x) => !Number.isInteger(x))) { errors.push(`Row ${n}: Correct must be the option number (or numbers, separated by commas).`); continue; }
          const idx = [];
          let bad = false;
          for (const x of nums) {
            const at = optNumbers.indexOf(x);
            if (at < 0) { bad = true; break; }
            if (!idx.includes(at)) idx.push(at);
          }
          if (bad) { errors.push(`Row ${n}: Correct points to an option that is empty or does not exist.`); continue; }
          q.options = opts;
          q.correct = idx.sort((a, b) => a - b);
        } else if (type === 'tf') {
          const c = cell('correct').toLowerCase();
          if (/^(true|yes|y|t|1)$/.test(c)) q.correct = true;
          else if (/^(false|no|n|f|0)$/.test(c)) q.correct = false;
          else { errors.push(`Row ${n}: for True / False, Correct must be TRUE or FALSE.`); continue; }
        } else {
          const acc = cell('accepted');
          if (acc.toUpperCase() === 'ANY') { q.open = true; q.accepted = []; }
          else {
            const list = acc.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
            if (!list.length) { errors.push(`Row ${n}: give at least one Accepted answer, or write ANY.`); continue; }
            if (list.length > 20) { errors.push(`Row ${n}: at most 20 accepted answers.`); continue; }
            q.open = false; q.accepted = list;
          }
        }
        questions.push(q);
      }
      if (!questions.length && !errors.length) errors.push('No questions were found under the header row.');
      return errors.length ? { questions: [], errors } : { questions, errors: [] };
    });
  }

  // Generic pieces for other screens (the contest template and exports): build a workbook, read every sheet, save a file.
  function saveFile(bytes, filename) {
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  window.QXlsx = { downloadTemplate, readQuestions, workbook, readXlsx, saveFile };
})();
