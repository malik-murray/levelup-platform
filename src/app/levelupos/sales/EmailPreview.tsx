import { offerHtml } from '@/lib/levelupos/offer-html.js';

export default function EmailPreview({body,fallback}:{body:string;fallback?:boolean}) {
  const html = offerHtml(body);
  if (!html) return fallback ? <p className="whitespace-pre-wrap">{body}</p> : null;
  return <details open className="my-3 min-w-0">
    <summary className="cursor-pointer text-sm font-semibold">Email preview</summary>
    <div className="mt-2 rounded-xl bg-white p-4 text-slate-900" dangerouslySetInnerHTML={{__html:html}} />
  </details>;
}
