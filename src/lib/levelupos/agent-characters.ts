// Presentation and navigation only. No agent scheduling, permissions or model calls.
export const AGENT_CHARACTERS = {
  chief: { name:'Chief', role:'Chief of Staff', color:'#ffc44d', shadow:'#8b4d0a', symbol:'✦', shape:'crown', href:'/levelupos/chief-of-staff', description:'Daily priorities, calendar and team coordination.' },
  sales: { name:'Scout', role:'Sales agent', color:'#ff8a52', shadow:'#9b321a', symbol:'↗', shape:'antenna', href:'/levelupos/sales', ask:'/levelupos/ask?agent=sales', description:'Prospects, outreach drafts and your first-client pipeline.' },
  career: { name:'Atlas', role:'Career agent', color:'#65b6ff', shadow:'#224b9d', symbol:'◆', shape:'cap', href:'/career', ask:'/levelupos/ask?agent=career', description:'Job discovery and application progress.' },
  finance: { name:'Vault', role:'Finance agent', color:'#4cdda5', shadow:'#11634f', symbol:'$', shape:'guard', href:'/finance/agent', ask:'/levelupos/ask?agent=finance', description:'Transactions, spending, budgets and financial reports.' },
  funding: { name:'Nova', role:'Funding agent', color:'#d4a0ff', shadow:'#6a3495', symbol:'✧', shape:'antenna', href:'/levelupos/funding', ask:'/levelupos/ask?agent=funding', description:'Grants, funding programs and eligibility reviews.' },
  contracting: { name:'Sentinel', role:'Contracting agent', color:'#a7bacc', shadow:'#46586d', symbol:'▣', shape:'guard', href:'/levelupos/contracts', ask:'/levelupos/ask?agent=contracting', description:'Public opportunities, deadlines and contract research.' },
  markets: { name:'Pulse', role:'Markets agent', color:'#51e4df', shadow:'#16737c', symbol:'⌁', shape:'cap', href:'/markets/agent', ask:'/levelupos/ask?agent=markets', description:'Stock and crypto research, reports and watchlists.' },
  workout: { name:'Forge', role:'Workout agent', color:'#ff797d', shadow:'#a02d39', symbol:'⚡', shape:'guard', href:'/levelupos', description:'Workout plans and training workflow.' },
  manager: { name:'Relay', role:'Workout manager', color:'#90a5ff', shadow:'#414da0', symbol:'⇄', shape:'antenna', href:'/levelupos', description:'Organizes requests into briefs for the workout agent.' },
  design: { name:'Prism', role:'Design & UX agent', color:'#ff9bd5', shadow:'#a03c7a', symbol:'✿', shape:'crown', href:'/dashboard', description:'Reviews layout, clarity, and accessibility.' },
  reliability: { name:'Shield', role:'Reliability / QA', color:'#a3dd55', shadow:'#436d16', symbol:'✓', shape:'guard', href:'https://github.com/malik-murray/levelup-platform/actions/workflows/levelup-qa.yml', description:'Shared test evidence and reliability checks.' },
  usage: { name:'Meter', role:'Cost & Usage', color:'#f7d877', shadow:'#89701f', symbol:'≋', shape:'cap', href:'/levelupos/performance', description:'Usage, cost and progress reporting.' },
  development: { name:'Architect', role:'Development agent', color:'#a8b8ff', shadow:'#444f9b', symbol:'⌘', shape:'crown', href:'/levelupos/development', description:'Approved development work and release reviews.' },
  news: { name:'Beacon', role:'News intelligence', color:'#68c8ff', shadow:'#255b89', symbol:'◎', shape:'antenna', href:'/newsfeed', description:'News feed and topic preferences.' },
} as const;
export type CharacterId = keyof typeof AGENT_CHARACTERS;
const routes: ReadonlyArray<readonly [string, CharacterId]> = [
  ['/levelupos/chief-of-staff','chief'], ['/levelupos/development','development'],
  ['/levelupos/performance','usage'], ['/levelupos/business','sales'], ['/levelupos/sales','sales'],
  ['/levelupos/funding','funding'], ['/levelupos/opportunities','funding'], ['/levelupos/contracts','contracting'],
  ['/levelupos/calendar','chief'], ['/finance','finance'], ['/career','career'], ['/resume','career'],
  ['/markets','markets'], ['/fitness','workout'], ['/newsfeed','news'], ['/levelupos','manager'],
];
const excluded = ['/guest','/preview','/auth','/onboarding','/login','/landing','/upgrade','/coming-soon','/levelupos/preview','/levelupos/ask','/levelupos/context'];
export function characterForPath(path: string): CharacterId | null {
  const match=(prefix:string)=>path===prefix||path.startsWith(prefix+'/');
  if (path==='/' || excluded.some(match)) return null;
  return routes.find(([prefix])=>match(prefix))?.[1] ?? null;
}
export function characterDestination(id: CharacterId): string { return AGENT_CHARACTERS[id].href; }
export function characterQuestion(id: CharacterId): string | null {
  const agent=AGENT_CHARACTERS[id]; return 'ask' in agent ? agent.ask : null;
}
