import React from 'react';
import { COMMENT_STATUS_CONFIG, CommentStatus } from '@/features/admin/data/comments';
import { StatusDot, type Tone } from './AdminBits';

const TONE: Record<CommentStatus, Tone> = { visible: 'green', hidden: 'gray', spam: 'red' };

export default function CommentStatusBadge({ status }: { status: CommentStatus }) {
  return <StatusDot tone={TONE[status] ?? 'gray'}>{COMMENT_STATUS_CONFIG[status].label}</StatusDot>;
}
