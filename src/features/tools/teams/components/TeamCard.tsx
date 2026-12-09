import Link from 'next/link';
import { ChevronRight, Copy } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import type { TeamSummary } from '../server/queries';
import { botColor } from '../lib/colors';

/** A team as a glass card: who is in it, in the order they hand work on, like a little relay. */
export default function TeamCard({ team }: { team: TeamSummary }) {
  const shown = team.members.slice(0, 5);
  const more = team.members.length - shown.length;
  return (
    <li className="ui-glass-card ui-author-card rounded-3xl">
      <Link href={`/tools/teams/${team.slug}`} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={team.name} />
      <div className="flex items-center gap-0.5" aria-label={`${team.members.length} bot: ${team.members.map(m => m.name).join(', ')}`}>
        {shown.map((m, i) => (
          <span key={i} className="flex items-center">
            {i > 0 && <ChevronRight size={14} className="text-muted/60" />}
            <span title={m.name} className={`flex h-8 w-8 items-center justify-center rounded-xl text-[13px] font-semibold text-white shadow-sm ${botColor(i).bg}`}>
              {i + 1}
            </span>
          </span>
        ))}
        {more > 0 && <span className="ml-1.5 text-xs font-medium text-muted">+{more}</span>}
      </div>
      {team.topic && (
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-ink/70">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: team.topic.color ?? '#64748b' }} />{team.topic.label}
        </p>
      )}
      <h2 className={`${team.topic ? 'mt-1.5' : 'mt-4'} line-clamp-2 text-[17px] font-semibold leading-tight tracking-tight text-ink`}>{team.name}</h2>
      <p className="mt-2 line-clamp-3 text-[15px] leading-snug text-muted">{team.description}</p>
      <div className="min-h-4 flex-1" />
      <div className="flex items-center justify-between gap-3 border-t border-line/60 pt-3.5">
        {team.author ? (
          <Link href={`/@${team.author.username ?? team.author.id}`} className="relative z-[2] flex min-w-0 items-center gap-2 text-xs text-muted hover:text-primary">
            <Avatar src={team.author.image} name={team.author.name} size={22} />
            <span className="truncate font-medium">{team.author.name}</span>
          </Link>
        ) : <span />}
        <span className="flex shrink-0 items-center gap-3 text-xs text-muted tabular-nums">
          <span>{team.members.length} bot</span>
          {team.copyCount > 0 && <span className="inline-flex items-center gap-1" title="Lượt dùng"><Copy size={12} />{team.copyCount}</span>}
        </span>
      </div>
    </li>
  );
}
