/**
 * LIVE-6: identity matcher dry run.
 *
 *   npx vite-node scripts/dev/identity-dryrun.ts <folder> [<folder> ...]
 *
 * Reads every PDF under the folders (recursively), computes each file's
 * identity signature the way the import path does (byte hash, DOI/ISBN, file
 * stem, text shingles from the first 60 pages), and runs matchExistingSource
 * on every pair. Prints each pair that some tier would match, with its tier and
 * reason, then totals per tier. Pairs in the fuzzy tiers (textbook,
 * revised-draft) are the ones the app now asks about (LIVE-5); a false match
 * in exact-bytes or canonical-id would be a correctness bug.
 *
 * Reports only; it changes no threshold.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  computeByteHash,
  computeTextShingles,
  extractCanonicalId,
  extractDocStem,
  matchExistingSource,
  type MatchCandidate,
} from "../../src/pdf/fingerprint";
import { extractPageTexts, type PdfLikeDoc } from "../../src/app/pdfImport";

interface Signature {
  file: string;
  title: string;
  contentHash: string;
  canonicalId?: string | undefined;
  stem: string;
  seqToken: string | null;
  textShingles?: string[] | undefined;
}

function pdfsUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...pdfsUnder(path));
    else if (/\.pdf$/i.test(name)) out.push(path);
  }
  return out;
}

async function signatureOf(file: string): Promise<Signature> {
  const bytes = new Uint8Array(readFileSync(file));
  const title = basename(file).replace(/\.pdf$/i, "");
  const { stem, seqToken } = extractDocStem(title);
  let pageTexts: string[] = [];
  try {
    const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
    pageTexts = await extractPageTexts(doc as unknown as PdfLikeDoc);
    await doc.destroy();
  } catch {
    // unreadable PDF: byte hash and stem only
  }
  const canonicalId = pageTexts.length > 0 ? extractCanonicalId(pageTexts) : undefined;
  const textShingles = pageTexts.length > 0 ? computeTextShingles(pageTexts) : undefined;
  return { file, title, contentHash: computeByteHash(bytes), canonicalId, stem, seqToken, textShingles };
}

function candidateOf(sig: Signature): MatchCandidate {
  return {
    contentHash: sig.contentHash,
    ...(sig.canonicalId != null ? { canonicalId: sig.canonicalId } : {}),
    stem: sig.stem,
    seqToken: sig.seqToken,
    ...(sig.textShingles != null ? { textShingles: sig.textShingles } : {}),
  };
}

const folders = process.argv.slice(2);
if (folders.length === 0) {
  console.error("usage: npx vite-node scripts/dev/identity-dryrun.ts <folder> [<folder> ...]");
  process.exit(2);
}
const files = folders.flatMap(pdfsUnder).sort();
const sigs: Signature[] = [];
for (const f of files) sigs.push(await signatureOf(f));

const byTier = new Map<string, number>();
let pairs = 0;
for (let i = 0; i < sigs.length; i++) {
  for (let j = 0; j < sigs.length; j++) {
    if (i === j) continue;
    // The import path tests the incoming file (j) against existing ones (i).
    const a = sigs[i]!;
    const b = sigs[j]!;
    if (j < i) continue; // report each unordered pair once, incoming = later file
    pairs++;
    const d = matchExistingSource({ ...candidateOf(b), stem: b.stem, seqToken: b.seqToken }, candidateOf(a));
    if (!d.matched) continue;
    byTier.set(d.tier!, (byTier.get(d.tier!) ?? 0) + 1);
    console.log(`${d.tier}\t${a.title}  <-  ${b.title}\t${d.reason}`);
  }
}
const withText = sigs.filter((s) => (s.textShingles?.length ?? 0) >= 4).length;
console.log("");
console.log(`files: ${sigs.length} (${withText} with usable text), pairs checked: ${pairs}`);
for (const tier of ["exact-bytes", "canonical-id", "textbook", "revised-draft"]) {
  console.log(`${tier}: ${byTier.get(tier) ?? 0}`);
}
