import type { CSSProperties } from 'react';
import { AGENT_CHARACTERS, type CharacterId } from '@/lib/levelupos/agent-characters';
import styles from './AgentCharacter.module.css';

export default function AgentCharacter({ id, size=48 }: { id:CharacterId; size?:number }) {
  const agent=AGENT_CHARACTERS[id];
  return <span aria-hidden="true" className={styles.avatar}
    style={{'--size':size+'px','--accent':agent.color,'--shadow':agent.shadow} as CSSProperties}>
    <span className={styles.halo}/>
    <span className={styles.body}><span className={styles.core}>{agent.symbol}</span></span>
    <span className={styles.ears}/>
    <span className={styles.head}><span className={styles.visor}><span className={styles.eye}/><span className={styles.eye}/></span></span>
    <span className={styles[agent.shape]}/>
  </span>;
}
