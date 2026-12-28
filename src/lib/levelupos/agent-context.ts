export const AGENT_SCOPES=['sales','career','finance','funding','contracting','markets'] as const;
export type AgentScope=typeof AGENT_SCOPES[number];
export const SCOPE_LABELS:Record<AgentScope,string>={sales:'Sales & business',career:'Career',finance:'Personal finance',funding:'Grants & funding',contracting:'Government contracting',markets:'Stock & crypto'};
export type AgentContext={scope:AgentScope;notes:string;enabled:boolean;origin:'user'|'chatgpt_summary';updated_at:string|null;suggested_notes:string|null;suggested_at:string|null};
export const CONTEXT_FIELDS='scope,notes,enabled,origin,updated_at,suggested_notes,suggested_at';
export const validScope=(v:unknown):v is AgentScope=>typeof v==='string'&&AGENT_SCOPES.includes(v as AgentScope);
export function emptyContext(scope:AgentScope):AgentContext{return {scope,notes:'',enabled:true,origin:'user',updated_at:null,suggested_notes:null,suggested_at:null};}
