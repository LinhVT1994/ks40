/*
 * A team as one prompt: an AI assistant plays each bot in turn, handing each result to the next, so a reader can run
 * the whole team in a single chat. Besides the relay, bots may message one another in any direction (cross-talk):
 * ask, send work back, check something; each pair at most TEAM_LIMITS.rounds times. Each bot's own prompt can also be
 * copied on its own.
 */
import { TEAM_LIMITS, type TeamLink } from './limits';

export type RunnableMember = { name: string; role: string; prompt: string; handoff?: string | null };

export function teamPrompt(team: { name: string; outcome?: string | null }, members: RunnableMember[], links: TeamLink[] = []): string {
  const roster = members.map((m, i) => `${i + 1}. ${m.name}: ${m.role}`).join('\n');
  const steps = members.map((m, i) => {
    const next = i < members.length - 1 ? members[i + 1].name : 'người dùng';
    return [
      `## Bước ${i + 1}: ${m.name}`,
      `Vai trò: ${m.role}`,
      '',
      m.prompt.trim(),
      '',
      `Giao cho ${next}: ${m.handoff?.trim() || 'kết quả của bước này'}.`,
      ...links.filter(l => l.from === i).map(l => `Nhắn @${members[l.to].name} khi: ${l.when}.`),
    ].join('\n');
  }).join('\n\n');
  return [
    `Bạn điều phối đội "${team.name}", gồm ${members.length} vai làm nối tiếp nhau:`,
    roster,
    team.outcome?.trim() ? `\nKết quả cuối cùng cần có: ${team.outcome.trim()}` : '',
    '\nCách làm: lần lượt đóng từng vai theo đúng thứ tự. Mở đầu mỗi bước bằng tiêu đề "Bước N: Tên vai", làm đúng phần việc của vai đó dựa trên kết quả bước trước, rồi chuyển sang bước sau. Nếu thiếu thông tin để bắt đầu, hãy hỏi tôi trước.',
    links.length
      ? `Trao đổi chéo: ngoài việc chuyền theo thứ tự, một vai có thể nhắn vai khác bằng "@Tên vai: nội dung" khi gặp đúng tình huống ghi ở bước của mình (hỏi thêm, nhờ kiểm tra, trả việc để sửa). Vai được nhắn trả lời hoặc sửa ngay, rồi quay lại vai đang làm. Mỗi cặp vai trao đổi tối đa ${TEAM_LIMITS.rounds} lượt; sau đó ghi chú điều còn vướng và đi tiếp.`
      : '',
    '',
    steps,
  ].filter(s => s !== '').join('\n');
}
