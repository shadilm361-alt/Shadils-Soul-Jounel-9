/**
 * YouTube Transcript Fetcher
 * 
 * Uses multiple public endpoints to reliably fetch YouTube video transcripts.
 * No API key required. Browser-compatible.
 */

export const getYoutubeId = (url: string): string | null => {
  if (!url) return null;
  try {
    const u = new URL(url);
    // Standard: youtube.com/watch?v=ID
    if (u.searchParams.has('v')) return u.searchParams.get('v');
    // youtube.com/live/ID, /shorts/ID, /embed/ID
    const pathMatch = u.pathname.match(/\/(live|shorts|embed|v)\/([a-zA-Z0-9_-]{11})/);
    if (pathMatch) return pathMatch[2];
    // youtu.be/ID
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.slice(1, 12);
      if (id.length === 11) return id;
    }
  } catch {
    const m = url.match(/(?:v=|live\/|shorts\/|embed\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
  }
  return null;
};

export interface VideoInfo {
  id: string;
  title: string;
  thumbnail: string;
  transcript: string;
}

const fetchVideoTitle = async (videoId: string): Promise<string> => {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    if (!res.ok) return 'YouTube Lecture';
    const data = await res.json();
    return data.title || 'YouTube Lecture';
  } catch {
    return 'YouTube Lecture';
  }
};

/**
 * Strategy 1: youtubetranscript.com — returns XML with timed captions
 */
const tryYoutubeTranscriptCom = async (videoId: string): Promise<string> => {
  const url = `https://youtubetranscript.com/?server_vid2=${videoId}`;
  const proxied = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
  
  const res = await fetch(proxied, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('allorigins failed');
  
  const raw = await res.json();
  const xml = raw.contents || '';
  
  // Parse XML: <text start="..." dur="...">TEXT</text>
  const textMatches = [...xml.matchAll(/<text[^>]*>([^<]+)<\/text>/gi)];
  if (!textMatches.length) throw new Error('No text in response');
  
  const text = textMatches
    .map(m => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  
  if (text.length < 50) throw new Error('Too short');
  return text;
};

/**
 * Strategy 2: Parse the YouTube watch page for caption tracks, then fetch them
 */
const tryYoutubePageParse = async (videoId: string): Promise<string> => {
  const ytUrl = `https://www.youtube.com/watch?v=${videoId}&hl=en`;
  const proxied = `https://api.allorigins.win/get?url=${encodeURIComponent(ytUrl)}`;
  
  const res = await fetch(proxied, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('Page fetch failed');
  
  const raw = await res.json();
  const html = raw.contents || '';
  
  // Find captionTracks in the page JSON
  const captionMatch = html.match(/"captionTracks":\[(.*?)\]/);
  if (!captionMatch) throw new Error('No caption tracks found on page');
  
  // Extract the first baseUrl
  const baseUrlMatch = captionMatch[1].match(/"baseUrl":"([^"]+)"/);
  if (!baseUrlMatch) throw new Error('No baseUrl found');
  
  const captionUrl = baseUrlMatch[1].replace(/\\u0026/g, '&');
  const captionProxied = `https://api.allorigins.win/get?url=${encodeURIComponent(captionUrl)}`;
  
  const captionRes = await fetch(captionProxied, { signal: AbortSignal.timeout(15000) });
  if (!captionRes.ok) throw new Error('Caption fetch failed');
  
  const captionData = await captionRes.json();
  const captionXml = captionData.contents || '';
  
  const textMatches = [...captionXml.matchAll(/<text[^>]*>([^<]+)<\/text>/gi)];
  if (!textMatches.length) throw new Error('No text in captions');
  
  const text = textMatches
    .map(m => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  
  if (text.length < 50) throw new Error('Too short');
  return text;
};

/**
 * Strategy 3: corsproxy.io fallback for the timedtext API
 */
const tryTimedTextApi = async (videoId: string): Promise<string> => {
  const langs = ['en', 'a.en'];
  for (const lang of langs) {
    try {
      const ytUrl = `https://www.youtube.com/api/timedtext?lang=${lang}&v=${videoId}&fmt=json3`;
      const proxied = `https://corsproxy.io/?${encodeURIComponent(ytUrl)}`;
      
      const res = await fetch(proxied, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) continue;
      
      const data = await res.json();
      if (!data?.events?.length) continue;
      
      const text = data.events
        .filter((e: any) => e.segs)
        .flatMap((e: any) => e.segs.map((s: any) => (s.utf8 || '').replace(/\n/g, ' ')))
        .join(' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      
      if (text.length > 50) return text;
    } catch { continue; }
  }
  throw new Error('timedtext API failed');
};

/**
 * Main transcript fetch — tries all strategies in order
 */
const fetchTranscript = async (videoId: string): Promise<string> => {
  const strategies = [
    { name: 'YouTube Transcript Service', fn: () => tryYoutubeTranscriptCom(videoId) },
    { name: 'YouTube Page Parse', fn: () => tryYoutubePageParse(videoId) },
    { name: 'Timed Text API', fn: () => tryTimedTextApi(videoId) },
  ];
  
  const errors: string[] = [];
  for (const s of strategies) {
    try {
      console.log(`[YouTube Journaler] Trying: ${s.name}`);
      const text = await s.fn();
      console.log(`[YouTube Journaler] Success with: ${s.name}`);
      return text;
    } catch (err: any) {
      console.warn(`[YouTube Journaler] ${s.name} failed:`, err.message);
      errors.push(err.message);
    }
  }
  
  throw new Error(
    'Could not fetch captions. This video may not have subtitles, or YouTube blocked access. Try a different video with CC/subtitles enabled.'
  );
};

export const fetchVideoInfo = async (url: string): Promise<VideoInfo> => {
  const id = getYoutubeId(url);
  if (!id) throw new Error('Invalid YouTube URL. Please paste a full YouTube video link.');

  const [title, transcript] = await Promise.all([
    fetchVideoTitle(id),
    fetchTranscript(id),
  ]);

  return {
    id,
    title,
    thumbnail: `https://img.youtube.com/vi/${id}/mqdefault.jpg`,
    transcript,
  };
};
