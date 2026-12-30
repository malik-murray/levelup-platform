// Only the fixed offer line becomes markup. All editable content is text.
/** @param {string} body */
export function offerHtml(body) {
  const line = 'No Charge and no ongoing commitment.';
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  if (!lines.includes(line)) return '';
  return '<div style="font:16px/1.5 Arial,sans-serif;overflow-wrap:anywhere">' +
    lines.map(text => text === line
      ? '<strong style="display:inline-block;background-color:#151515;color:#F5B504;font:bold 23px/32px Arial,sans-serif;padding:2px 10px;border-radius:5px">No Charge</strong> and <strong>no ongoing commitment.</strong>'
      : text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    ).join('<br>') + '</div>';
}
