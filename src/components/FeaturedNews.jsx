import { Link } from 'react-router-dom';
import NewsImage from './NewsImage';
import { getArticlePath } from '../utils/articlePaths';

const FeaturedNews = ({ article, priority = false }) => {
  if (!article) return null;

  return (
    <Link
      to={getArticlePath(article)}
      className="group block h-full w-full max-w-full overflow-hidden rounded-xl sm:rounded-2xl bg-white shadow-md ring-1 ring-black/5"
    >
      <div className="aspect-[16/10] sm:aspect-[16/9] overflow-hidden bg-stone-100">
        <NewsImage
          src={article.featuredImage}
          seed={article.slug}
          alt={article.imageAlt || article.title}
          className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.02]"
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 92vw, 66vw"
        />
      </div>
      <div className="p-3.5 sm:p-4 md:p-5">
        {article.category && (
          <span className="inline-flex items-center rounded-full bg-teal-600 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-semibold text-white font-tamil mb-2">
            {article.category.nameTamil || article.category.name}
          </span>
        )}
        <h2 className="text-lg sm:text-xl md:text-2xl lg:text-3xl font-bold font-headline font-tamil leading-snug sm:leading-tight text-slate-900 group-hover:text-teal-800 transition-colors line-clamp-3 sm:line-clamp-none">
          {article.title}
        </h2>
        {article.excerpt ? (
          <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm md:text-base text-slate-600 leading-relaxed line-clamp-2 font-tamil">
            {article.excerpt}
          </p>
        ) : null}
      </div>
    </Link>
  );
};

export default FeaturedNews;
