import { Link } from 'react-router-dom';
import { formatDateTime } from '../utils/helpers';

/**
 * Byline: 2 lines on mobile (name, then date); 1 line on sm+.
 * நிருபர் : Name
 * வெளியீடு : Date
 */
const ArticleMetaByline = ({
  authorName,
  authorSlug,
  authorLabel = 'நிருபர்',
  publishedAt,
  publishedLabel = 'வெளியீடு',
  className = '',
  compact = false,
  bordered = !compact,
}) => {
  const hasAuthor = Boolean(authorName?.trim());
  const hasDate = Boolean(publishedAt);
  if (!hasAuthor && !hasDate) return null;

  const authorValue = hasAuthor ? (
    authorSlug ? (
      <Link
        to={`/author/${authorSlug}`}
        className="font-semibold text-teal-700 hover:text-teal-800 hover:underline underline-offset-2"
      >
        {authorName}
      </Link>
    ) : (
      <span className="font-semibold text-teal-700">{authorName}</span>
    )
  ) : null;

  const labelCls = 'font-semibold text-slate-800 shrink-0';
  const colonCls = 'font-normal text-slate-500';

  if (compact) {
    return (
      <div
        className={`flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-1.5 text-[11px] sm:text-xs font-tamil ${className}`}
      >
        {hasAuthor && (
          <span className="inline-flex items-baseline gap-1 min-w-0">
            <span className={labelCls}>
              {authorLabel}
              <span className={colonCls}> :</span>
            </span>
            <span className="min-w-0 truncate">{authorValue}</span>
          </span>
        )}
        {hasAuthor && hasDate ? (
          <span className="hidden sm:inline text-slate-300 select-none" aria-hidden>
            •
          </span>
        ) : null}
        {hasDate && (
          <span className="inline-flex items-baseline gap-1 shrink-0">
            <span className={labelCls}>
              {publishedLabel}
              <span className={colonCls}> :</span>
            </span>
            <time dateTime={publishedAt} className="text-slate-600">
              {formatDateTime(publishedAt)}
            </time>
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-2.5 text-sm font-tamil ${
        bordered ? 'mb-6 pb-4 border-b border-slate-200' : ''
      } ${className}`}
      aria-label="கட்டுரை விவரங்கள்"
    >
      {hasAuthor && (
        <p className="m-0 inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
          <span className={labelCls}>
            {authorLabel}
            <span className={colonCls}> :</span>
          </span>
          {authorValue}
        </p>
      )}

      {hasAuthor && hasDate ? (
        <span className="hidden sm:inline text-slate-300 select-none" aria-hidden>
          •
        </span>
      ) : null}

      {hasDate && (
        <p className="m-0 inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className={labelCls}>
            {publishedLabel}
            <span className={colonCls}> :</span>
          </span>
          <time dateTime={publishedAt} className="text-slate-600">
            {formatDateTime(publishedAt)}
          </time>
        </p>
      )}
    </div>
  );
};

export default ArticleMetaByline;
