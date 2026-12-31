// Render free-offer wording with the brand style. All editable content is text.
/** @param {string} body */
export function offerHtml(body) {
  const lines=body.replace(/\r\n?/g,'\n').split('\n');
  const free=/\b(?:no[ -]+charge|no[ -]+cost|free of charge|for free|free (?:pilot|trial|automation|consultation|assessment|project))\b/i;
  if(!lines.some(line=>free.test(line)))return '';
  const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const highlight=text=>'<strong style="display:inline-block;background-color:#151515;color:#F5B504;font:bold 23px/32px Arial,sans-serif;padding:2px 10px;border-radius:5px">'+text+'</strong>';
  return '<div style="font:16px/1.5 Arial,sans-serif;overflow-wrap:anywhere">'+
    lines.map(line=>escape(line).replace(new RegExp(free.source,'gi'),highlight)
      .replace(/\bno on[ -]?going commitment\./gi,text=>'<strong>'+text+'</strong>')).join('<br>')+'</div>';
}
