import * as cheerio from 'cheerio';
import type { JobDetails } from '../types.js';
import { clean, decodeFlight, fetchText, flightText } from './util.js';

/**
 * Best-effort description for an arbitrary apply page (micro1, Lever, Ethos…):
 * JSON-LD JobPosting → meta description → main text.
 */
export async function fetchGenericDetails(url: string): Promise<JobDetails> {
  const html = await fetchText(url);
  const $ = cheerio.load(html);
  const fetchedAt = new Date().toISOString();

  // micro1 (and other Next.js job boards): description lives in the flight payload.
  const flight = decodeFlight(html);
  const ref = flight.match(/"job_description":"(?:\$([0-9a-f]+)|((?:[^"\\]|\\.){40,}))"/);
  if (ref) {
    const body = ref[1] ? flightText(flight, ref[1]) : JSON.parse(`"${ref[2]}"`);
    if (body) return { sections: htmlToSections(body), fetchedAt };
  }

  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data = JSON.parse($(el).text());
      const items = Array.isArray(data) ? data : [data, ...(data['@graph'] ?? [])];
      const posting = items.find((d: { '@type'?: string }) => d?.['@type'] === 'JobPosting');
      if (posting?.description) return { sections: htmlToSections(String(posting.description)), fetchedAt };
    } catch {
      /* ignore */
    }
  }

  const lever = $('.section-wrapper .section, [data-qa="job-description"]');
  if (lever.length) return { sections: htmlToSections(lever.map((_, e) => $(e).html()).get().join('')), fetchedAt };

  const meta = $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content');
  if (meta) return { sections: [{ heading: 'Overview', paragraphs: [clean(meta)], bullets: [] }], fetchedAt };

  return { sections: [], fetchedAt };
}

export function htmlToSections(html: string): JobDetails['sections'] {
  const $ = cheerio.load(`<div id="root">${html}</div>`);
  const sections: JobDetails['sections'] = [];
  let current = { heading: 'Description', paragraphs: [] as string[], bullets: [] as string[] };
  const flush = () => { if (current.paragraphs.length || current.bullets.length) sections.push(current); };

  $('#root').find('h1,h2,h3,h4,p,li,strong,b').each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const text = clean($(el).text());
    if (!text) return;
    if (/^h\d$/.test(tag) || ((tag === 'strong' || tag === 'b') && $(el).parent().text().trim() === $(el).text().trim() && text.length < 60)) {
      flush();
      current = { heading: text.replace(/:$/, ''), paragraphs: [], bullets: [] };
    } else if (tag === 'li') current.bullets.push(text);
    else if (tag === 'p' && clean($(el).find('strong,b').text()) !== text) current.paragraphs.push(text);
  });
  flush();
  if (!sections.length) {
    const text = clean($('#root').text());
    if (text) sections.push({ heading: 'Description', paragraphs: [text], bullets: [] });
  }
  return sections;
}
