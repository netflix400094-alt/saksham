// Resume upload, read entirely on this device: PDF (Mozilla pdf.js), DOCX (unzipped in the browser) or TXT,
// then AI structuring into the profile the panel reads.
import { chatJson } from "./llm.js";
import { now } from "./util.js";

const MAX_BYTES = 6 * 1024 * 1024;

export class ResumeError extends Error {}

export async function extractText(file) {
  if (file.size > MAX_BYTES) throw new ResumeError("That file is larger than 6 MB. Export a smaller PDF or upload the DOCX.");
  const name = (file.name || "").toLowerCase();
  const buf = new Uint8Array(await file.arrayBuffer());
  const isPdf = name.endsWith(".pdf") || String.fromCharCode(...buf.slice(0, 5)) === "%PDF-";
  let text;
  if (isPdf) text = await pdfText(buf);
  else if (name.endsWith(".docx") || (buf[0] === 0x50 && buf[1] === 0x4b)) text = await docxText(buf);
  else if (/\.(txt|md)$/.test(name) || file.type.startsWith("text/")) text = new TextDecoder().decode(buf);
  else if (name.endsWith(".doc")) throw new ResumeError("Old .doc files can't be read. Save it as PDF or DOCX and upload again.");
  else throw new ResumeError("Upload a PDF, DOCX or TXT resume.");
  text = text.replace(/[ \t\u00a0]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
  if (text.length < 80) throw new ResumeError("Couldn't find text in that file (a scanned image?). Upload a text-based PDF or DOCX, or paste the text.");
  return text.slice(0, 20000);
}

let pdfjs = null;
async function pdfText(buf) {
  try {
    if (!pdfjs) {
      pdfjs = await import(new URL("../../vendor/pdf.min.mjs", import.meta.url).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("../../vendor/pdf.worker.min.mjs", import.meta.url).href;
    }
    const doc = await pdfjs.getDocument({ data: buf, isEvalSupported: false, disableFontFace: true }).promise;
    const pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, 8); i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let line = "", out = [];
      for (const it of tc.items) {
        if (!("str" in it)) continue;
        line += it.str;
        if (it.hasEOL) { out.push(line); line = ""; }
        else if (it.str && !it.str.endsWith(" ")) line += " ";
      }
      if (line) out.push(line);
      pages.push(out.join("\n"));
    }
    doc.destroy();
    return pages.join("\n");
  } catch (e) {
    if (e instanceof ResumeError) throw e;
    throw new ResumeError(`Couldn't read that PDF (${e.name || "error"}). Try the DOCX, or paste the text.`);
  }
}

/** Read word/document.xml out of the DOCX zip (no library: the zip directory plus the browser's inflate). */
async function docxText(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new ResumeError("That doesn't look like a valid DOCX file.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const fname = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (fname !== "word/document.xml") continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = buf.subarray(start, start + csize);
    let xml;
    if (method === 0) xml = dec.decode(data);
    else if (method === 8 && typeof DecompressionStream !== "undefined") {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      xml = await new Response(stream).text();
    } else throw new ResumeError("This browser can't open DOCX files. Upload a PDF or paste the text.");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const lines = [];
    for (const para of doc.getElementsByTagNameNS(W, "p")) {
      let s = "";
      const walk = (node) => {
        for (const c of node.childNodes) {
          if (c.namespaceURI === W && c.localName === "t") s += c.textContent;
          else if (c.namespaceURI === W && (c.localName === "tab" || c.localName === "br")) s += " ";
          else if (c.nodeType === 1 && c.localName !== "p") walk(c);
        }
      };
      walk(para);
      if (s.trim()) lines.push(s.trim());
    }
    return lines.join("\n");
  }
  throw new ResumeError("That doesn't look like a valid DOCX file.");
}

const SYS = "You read an Indian engineer's resume the way an interview panel does before the call. Extract only facts present in the text; never invent. Keep the candidate's own wording for numbers and technologies.";

const userPrompt = (text) => `Resume:
${text.slice(0, 12000)}

Return JSON:
{"name": "", "email_present": true, "phone_present": true,
 "experience_years": <total full-time years as a number, internships excluded; null if unclear>,
 "current_role": "", "current_company": "", "location": "",
 "education": "degree, branch, college, year, CGPA/percentage if given",
 "skills": "comma separated, most important first",
 "experience": [{"company": "", "role": "", "from": "", "to": "", "highlights": "1-2 sentences with numbers"}],
 "projects": [{"name": "short name", "summary": "2-4 sentences: what it does, stack, own contribution, key numbers and challenges"}],
 "achievements": ["patents, papers, awards, ranks, certifications"],
 "probe_points": ["5-8 things a sharp interviewer would cross-question: vague claims, buzzwords, big numbers, short stints or gaps, technologies listed but not used in any project"]}`;

/** AI extraction of profile fields. Throws when no AI provider is available. */
export async function structure(text) {
  const [out] = await chatJson(SYS, userPrompt(text), { maxTokens: 3200, temperature: 0.1 });
  delete out._model;
  return out;
}

/** The resume becomes what the panel sees: its projects replace the old list (kept as a backup). */
export function mergeIntoProfile(profile, x, text, filename) {
  const p = { ...profile, resume_text: text, resume_file: filename, resume_uploaded: now() };
  for (const k of ["name", "current_role", "current_company", "location", "education", "skills"]) {
    const v = x[k];
    if (typeof v === "string" && v.trim()) p[k] = v.trim();
  }
  const yrs = parseFloat(x.experience_years);
  if (Number.isFinite(yrs) && yrs >= 0 && yrs <= 45) p.experience_years = Math.round(yrs * 10) / 10;
  const projects = (x.projects || []).filter((q) => q && typeof q === "object" && q.name)
    .map((q) => ({ name: String(q.name).trim().slice(0, 90), summary: String(q.summary || "").trim().slice(0, 900) }));
  if (projects.length) {
    if (p.projects?.length && !p.projects_backup?.length) p.projects_backup = p.projects;
    p.projects = projects.slice(0, 8);
  }
  p.experience = (x.experience || []).filter((e) => e && typeof e === "object" && (e.company || e.role)).slice(0, 8)
    .map((e) => Object.fromEntries(["company", "role", "from", "to", "highlights"].map((k) => [k, String(e[k] || "").trim().slice(0, 300)])));
  p.achievements = (x.achievements || []).filter(Boolean).map((a) => String(a).slice(0, 200)).slice(0, 8);
  p.probe_points = (x.probe_points || []).filter(Boolean).map((a) => String(a).slice(0, 220)).slice(0, 8);
  return p;
}
