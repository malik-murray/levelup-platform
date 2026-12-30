// Product heuristics. Keep measurements only, never page copy or field values.
export const screens: Record<string,string> = {
  '/dashboard':'Dashboard', '/levelupos/sales':'Sales', '/levelupos/business':'Business',
  '/levelupos/ask':'Inbox', '/levelupos/performance':'Usage', '/levelupos/context':'Context',
  '/levelupos/funding':'Funding', '/levelupos/contracts':'Contracts', '/career':'Career',
  '/finance/agent':'Finance agent', '/markets/agent':'Markets', '/levelupos':'Command center',
  '/levelupos/chief-of-staff':'Chief of Staff', '/finance':'Finance', '/levelupos/calendar':'Calendar'
};

export const rules = {
  overflow: ['High','Content runs off the screen','Let rows wrap and shrink wide panels. Keep wide tables in their own labeled scroll area.','Reach every action without moving the whole page sideways.'],
  unnamed: ['High','Controls may be hard to identify','Give icon buttons and fields a clear action or label.','Check each control by keyboard and screen reader.'],
  cramped: ['Medium','Actions are easy to hit by mistake','Increase small targets toward 44 px and leave at least 8 px between neighbors.','Try tapping both actions with one thumb.'],
  nested: ['Medium','Scrolling can get trapped','Use one scrolling surface or expand short lists in place.','Swipe from the list to the next section without changing direction.'],
  dense: ['Medium','Too many choices compete for attention','Keep the main action visible and group secondary choices under More.','Can a first-time visitor pick the next step immediately?'],
  structure: ['Medium','Long page has few landmarks','Group related tasks under descriptive headings and add a jump link.','Find the right section by scanning headings alone.'],
  copy: ['Review','Instructions slow down scanning','Lead with a verb and move background detail into expandable help.','Can you complete the task without reading the extra detail?'],
  depth: ['Review','Key actions may take too much scrolling','Show the next task first and collapse completed or low-priority sections.','Compare screen lengths before and after at the same width.']
} as const;
export type Rule = keyof typeof rules;
export type Finding = {rule: Rule; evidence: string};
export type Report = {screen:string; width:number; height:number; at:number; pages:number; findings:Finding[]};

export function inspect(screen:string) {
  const root=document.documentElement;
  const width=root.clientWidth, height=Math.max(1,innerHeight);
  const pages=Math.round(root.scrollHeight/height*10)/10;
  const findings:Finding[]=[];
  const targets=new Map<Rule,HTMLElement>();
  function add(rule:Rule,evidence:string,node?:HTMLElement) {
    findings.push({rule,evidence});
    if(node) targets.set(rule,node);
  }
  const controls='button,a[href],input:not([type=hidden]),select,textarea,[role=button]';
  const rows=Array.from(document.querySelectorAll<HTMLElement>(controls+',h1,h2,h3,p,section,main,article,div,ul'))
    .filter(el=>!el.closest('[data-design-review],[hidden],[inert],[aria-hidden=true]'))
    // Closed details can retain stale rectangles even when their controls are invisible.
    .filter(el=>!el.closest('details:not([open]) > :not(summary)'))
    .map(el=>({el,box:el.getBoundingClientRect()}))
    .filter(({el,box})=>box.width>0 && box.height>0 && getComputedStyle(el).visibility==='visible');
  const actions=rows.filter(({el})=>el.matches(controls));
  const position=(el:HTMLElement)=>' · '+el.tagName.toLowerCase()+' near screen '+Math.max(1,Math.floor((el.getBoundingClientRect().top+scrollY)/height)+1);
  const excess=root.scrollWidth-width;
  if(excess>2) add('overflow',excess+' px wider than viewport',rows.find(r=>r.box.right>width+2)?.el);
  const unnamed=actions.filter(({el})=>!(
    el.innerText.trim() || el.getAttribute('aria-label')?.trim() || el.title ||
    el.getAttribute('aria-labelledby')?.split(/\s+/).some(id=>document.getElementById(id)?.textContent?.trim()) ||
    el.querySelector('img[alt]:not([alt=""]),svg title') ||
    ('labels' in el && (el as HTMLInputElement).labels?.length) ||
    el.matches('input[type=submit],input[type=reset],input[type=button][value]')
  ));
  if(unnamed.length) add('unnamed',unnamed.length+' without a detected label'+position(unnamed[0].el),unnamed[0].el);
  const crowded=actions.filter(({el,box:b})=>Math.min(b.width,b.height)<36 && actions.some(({el:other,box:c})=>
    other!==el && other.parentElement===el.parentElement &&
    Math.max(c.left-b.right,b.left-c.right,c.top-b.bottom,b.top-c.bottom)<8));
  if(crowded.length) add('cramped',crowded.length+' targets under 36 px with less than 8 px clearance'+position(crowded[0].el),crowded[0].el);
  const scrolls=rows.filter(({el})=>el.scrollHeight>el.clientHeight+24 && /^(auto|scroll)$/.test(getComputedStyle(el).overflowY));
  if(pages>1.1 && scrolls.length) add('nested',scrolls.length+' inner scroll areas'+position(scrolls[0].el),scrolls[0].el);
  const fold=actions.filter(({box})=>box.top+scrollY<height && box.bottom+scrollY>0);
  if(fold.length>14) add('dense',fold.length+' controls on the first screen',fold[14].el);
  const headings=rows.filter(({el})=>el.matches('h1,h2,h3')).length;
  if(pages>=3 && headings<2) add('structure',headings+' major headings across '+pages+' screens');
  const long=rows.find(({el})=>el.matches('p') && el.innerText.length>280);
  if(long) add('copy',long.el.innerText.length+' characters in one paragraph'+position(long.el),long.el);
  if(pages>=4) add('depth',pages+' screens tall');
  return {report:{screen,width,height,pages,at:Date.now(),findings},targets};
}
