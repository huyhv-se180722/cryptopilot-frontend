import { Link } from 'react-router-dom';
import { MessageSquareText } from 'lucide-react';
import {
  buttonClassName,
  type ButtonSize,
} from '../../../components/ui/button-styles';
import { useCopy } from '../../../hooks/use-copy';
import { postPath } from './post-format';

/**
 * Where a plan's "Share to community" stood once the plan is shared: a plan
 * is shared by one post only (D-165), so its screens open that post instead
 * (T-166).
 */
export function SharedPlanPostLink({
  postId,
  size = 'md',
}: {
  postId: string;
  size?: ButtonSize;
}) {
  const c = useCopy().community.sharedPlan;
  return (
    <Link
      to={postPath(postId)}
      title={c.viewSharedHint}
      className={buttonClassName('secondary', size, 'no-underline')}
    >
      <MessageSquareText size={size === 'sm' ? 13 : 14} aria-hidden="true" />
      {c.viewShared}
    </Link>
  );
}
