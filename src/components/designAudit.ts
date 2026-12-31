// Product heuristics. Keep measurements only, never page copy or field values.
export const screens: Record<string,string> = {
  '/dashboard':'Dashboard', '/levelupos/sales':'Sales', '/levelupos/business':'Business',
  '/levelupos/ask':'Inbox', '/levelupos/performance':'Usage', '/levelupos/context':'Context',
  '/levelupos/funding':'Funding', '/levelupos/contracts':'Contracts', '/career':'Career',
  '/finance/agent':'Finance agent', '/markets/agent':'Markets', '/levelupos':'Command center',
  '/levelupos/chief-of-staff':'Chief of Staff', '/finance':'Finance', '/levelupos/calendar':'Calendar'
};

// Keep the existing release-gate registry stable. Full-app audits use this expanded
// inventory and report separately; no raw record IDs or query strings are saved.
export const appScreens: Record<string,string> = {
  ...screens,
  "/auth/update-password":"Auth · Update Password",
  "/career/applications":"Career · Applications",
  "/coming-soon":"Coming Soon",
  "/emotions":"Emotions",
  "/emotions/test":"Emotions · Test",
  "/emotions/test/results":"Emotions · Test · Results",
  "/finance/accounts":"Finance · Accounts",
  "/finance/budget":"Finance · Budget",
  "/finance/chat":"Finance · Chat",
  "/finance/concierge":"Finance · Concierge",
  "/finance/concierge/budget":"Finance · Concierge · Budget",
  "/finance/concierge/insights":"Finance · Concierge · Insights",
  "/finance/concierge/subscriptions":"Finance · Concierge · Subscriptions",
  "/finance/concierge/survey":"Finance · Concierge · Survey",
  "/finance/concierge/upload":"Finance · Concierge · Upload",
  "/finance/reports":"Finance · Reports",
  "/finance/review":"Finance · Review",
  "/finance/settings/integrations":"Finance · Settings · Integrations",
  "/finance/transactions":"Finance · Transactions",
  "/fitness":"Fitness",
  "/fitness/body-map":"Fitness · Body Map",
  "/fitness/calories":"Fitness · Calories",
  "/fitness/exercises":"Fitness · Exercises",
  "/fitness/exercises/saved":"Fitness · Exercises · Saved",
  "/fitness/macros":"Fitness · Macros",
  "/fitness/meals":"Fitness · Meals",
  "/fitness/metrics":"Fitness · Metrics",
  "/fitness/more":"Fitness · More",
  "/fitness/nutrition":"Fitness · Nutrition",
  "/fitness/plans":"Fitness · Plans",
  "/fitness/progress":"Fitness · Progress",
  "/fitness/sessions":"Fitness · Sessions",
  "/fitness/settings":"Fitness · Settings",
  "/fitness/settings/integrations":"Fitness · Settings · Integrations",
  "/fitness/settings/profile":"Fitness · Settings · Profile",
  "/fitness/workout-generator":"Fitness · Workout Generator",
  "/fitness/workouts":"Fitness · Workouts",
  "/goals":"Goals",
  "/guest":"Guest",
  "/guest/dashboard":"Guest · Dashboard",
  "/guest/habit":"Guest · Habit",
  "/guest/habit/new":"Guest · Habit · New",
  "/habit":"Habit",
  "/habit/categories":"Habit · Categories",
  "/habit/color":"Habit · Color",
  "/habit/goal":"Habit · Goal",
  "/habit/groups":"Habit · Groups",
  "/habit/groups/templates":"Habit · Groups · Templates",
  "/habit/icon":"Habit · Icon",
  "/habit/new":"Habit · New",
  "/habit/repeat":"Habit · Repeat",
  "/habit/today":"Habit · Today",
  "/habit/type":"Habit · Type",
  "/habit/weekly-plan":"Habit · Weekly Plan",
  "/home-search":"Home Search",
  "/landing":"Landing",
  "/levelupos/opportunities":"Levelupos · Opportunities",
  "/levelupos/preview":"Levelupos · Preview",
  "/login":"Login",
  "/markets":"Markets",
  "/markets/alerts":"Markets · Alerts",
  "/markets/portfolio":"Markets · Portfolio",
  "/markets/settings":"Markets · Settings",
  "/newsfeed":"Newsfeed",
  "/newsfeed/settings":"Newsfeed · Settings",
  "/onboarding/preview":"Onboarding · Preview",
  "/preview":"Preview",
  "/preview/dashboard":"Preview · Dashboard",
  "/preview/finance":"Preview · Finance",
  "/preview/fitness":"Preview · Fitness",
  "/preview/habit":"Preview · Habit",
  "/preview/habit/today":"Preview · Habit · Today",
  "/preview/habit/weekly-plan":"Preview · Habit · Weekly Plan",
  "/reflection":"Reflection",
  "/resume":"Resume",
  "/resume/archive":"Resume · Archive",
  "/resume/content":"Resume · Content",
  "/resume/onboarding":"Resume · Onboarding",
  "/resume/other-apps":"Resume · Other Apps",
  "/resume/settings":"Resume · Settings",
  "/score-analysis":"Score Analysis",
  "/settings":"Settings",
  "/sports-betting":"Sports Betting",
  "/todo":"Todo",
  "/trends":"Trends",
  "/trends/breakdown":"Trends · Breakdown",
  "/trends/completed":"Trends · Completed",
  "/trends/streaks":"Trends · Streaks",
  "/upgrade":"Upgrade",
  "/levelupos/development":"Levelupos · Development"
};
const detailScreens: [string,string,string][] = [
  ["/finance/budget/category/[categoryId]","Finance · Budget · Category · Detail","/finance/budget/category"],
  ["/finance/categorize/[id]","Finance · Categorize · Detail","/finance/categorize"],
  ["/fitness/exercises/[slug]","Fitness · Exercises · Detail","/fitness/exercises"],
  ["/fitness/muscles/[slug]","Fitness · Muscles · Detail","/fitness/muscles"],
  ["/fitness/plans/[id]","Fitness · Plans · Detail","/fitness/plans"],
  ["/fitness/sessions/[id]","Fitness · Sessions · Detail","/fitness/sessions"],
  ["/guest/habit/[id]/edit","Guest · Habit · Detail · Edit","/guest/habit"],
  ["/habit/[id]/edit","Habit · Detail · Edit","/habit"],
  ["/habit/weekly-plan/[id]/edit","Habit · Weekly Plan · Detail · Edit","/habit/weekly-plan"],
  ["/habit/weekly-plan/todo/[id]/edit","Habit · Weekly Plan · Todo · Detail · Edit","/habit/weekly-plan/todo"],
  ["/markets/[symbol]","Markets · Detail","/markets"]
];
export function appScreen(path:string):string|undefined {
  if(Object.hasOwn(appScreens,path)) return appScreens[path];
  const parts=path.split('/');
  return detailScreens.find(([pattern])=>{
    const expected=pattern.split('/');
    return expected.length===parts.length&&expected.every((p,i)=>p.startsWith('[')?!!parts[i]:p===parts[i]);
  })?.[1];
}
export function screenRoute(screen:string):string|undefined {
  if(screen.startsWith('Dashboard · ')) return '/dashboard?view='+encodeURIComponent(screen.slice('Dashboard · '.length));
  const exact=Object.keys(appScreens).find(p=>appScreens[p]===screen);if(exact)return exact;
  let parent=detailScreens.find(([,label])=>label===screen)?.[2];
  while(parent&&!Object.hasOwn(appScreens,parent))parent=parent.slice(0,parent.lastIndexOf('/'));
  return parent||undefined;
}
export const historyLimit=360;
export function viewBucket(width:number) {return width<768?'mobile':width<1100?'tablet':'desktop';}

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
