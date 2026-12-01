import { lazy, Suspense, useEffect, useState } from 'react';
import { articleService, albumService, categoryService } from '../services/articleService';
import FeaturedNews from '../components/FeaturedNews';
import { LatestNews, PopularNews } from '../components/LatestNews';
import CategorySection from '../components/CategorySection';
import Advertisement from '../components/Advertisement';
import AdSenseSlot from '../components/AdSenseSlot';
import NewsCard from '../components/NewsCard';
import LazyMount from '../components/LazyMount';
import { SkeletonCard } from '../components/Loading';
import CategoryScrollSection from '../components/CategoryScrollSection';
import FeaturePortalCards from '../components/FeaturePortalCards';
import CategoryDeckSection from '../components/CategoryDeckSection';
import { CATEGORY_SLUGS, CATEGORY_TITLES, SITE_CATEGORIES } from '../utils/helpers';
import { useHorizontalScroll } from '../hooks/useHorizontalScroll';
import { Helmet } from 'react-helmet-async';

/** Below-fold chunks — keep initial JS small so homepage opens faster */
const YoutubeVideoSlider = lazy(() => import('../components/YoutubeVideoSlider'));
const InstagramPostsSection = lazy(() => import('../components/InstagramPostsSection'));
const GoogleNewsSection = lazy(() => import('../components/GoogleNewsSection'));
const GovernmentNotificationsSection = lazy(() => import('../components/GovernmentNotificationsSection'));
const ExploreAlbumsSection = lazy(() => import('../components/ExploreAlbumsSection'));
const DistrictNews = lazy(() => import('../components/DistrictNews'));

const SectionFallback = ({ h = 160 }) => (
  <div className="mb-8 rounded-2xl bg-stone-100/80 animate-pulse" style={{ minHeight: h }} aria-hidden />
);

const CAT_BATCH = 4;

const Home = () => {
  const [featured, setFeatured] = useState([]);
  const [latest, setLatest] = useState([]);
  const [recentUpdated, setRecentUpdated] = useState([]);
  const [importantNews, setImportantNews] = useState([]);
  const [breakingNews, setBreakingNews] = useState([]);
  const [popular, setPopular] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [albumsLoading, setAlbumsLoading] = useState(true);
  const [categoryData, setCategoryData] = useState({});
  const [homeCatSlugs, setHomeCatSlugs] = useState(CATEGORY_SLUGS);
  const [heroLoading, setHeroLoading] = useState(true);
  const [catsLoading, setCatsLoading] = useState(true);

  // Which category sections are enabled on homepage (admin Categories → Homepage)
  useEffect(() => {
    let cancelled = false;
    categoryService
      .getAll({ homepage: 'true' })
      .then(({ data }) => {
        if (cancelled) return;
        const enabled = new Set((data.data || []).map((c) => c.slug));
        const ordered = SITE_CATEGORIES.map((c) => c.slug).filter((slug) => enabled.has(slug));
        setHomeCatSlugs(ordered.length ? ordered : CATEGORY_SLUGS);
      })
      .catch(() => {
        if (!cancelled) setHomeCatSlugs(CATEGORY_SLUGS);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Critical path only — paint hero ASAP (do not wait for 20 category APIs)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [featuredRes, latestRes, recentRes, popularRes, importantRes, breakingRes] =
          await Promise.allSettled([
            articleService.getFeatured(),
            articleService.getLatest(12, { by: 'published' }),
            articleService.getLatest(10, { by: 'updated', days: 7 }),
            articleService.getPopular(5),
            articleService.getImportant(10),
            articleService.getBreaking(50),
          ]);
        if (cancelled) return;
        setFeatured(
          featuredRes.status === 'fulfilled' ? featuredRes.value.data.data || [] : []
        );
        const latestList =
          latestRes.status === 'fulfilled' ? latestRes.value.data.data || [] : [];
        const recentList =
          recentRes.status === 'fulfilled' ? recentRes.value.data.data || [] : [];
        const importantList =
          importantRes.status === 'fulfilled' ? importantRes.value.data.data || [] : [];
        const breakingList =
          breakingRes.status === 'fulfilled' ? breakingRes.value.data.data || [] : [];
        setLatest(latestList);
        setRecentUpdated(recentList.length ? recentList : latestList.slice(0, 10));
        setImportantNews(importantList.slice(0, 10));
        setBreakingNews(breakingList);
        const popularRaw =
          popularRes.status === 'fulfilled' ? popularRes.value.data.data || [] : [];
        setPopular(popularRaw.slice(0, 5));
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setHeroLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Homepage albums carousel
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setAlbumsLoading(true);
      try {
        const { data } = await albumService.getPublic({ limit: 12, page: 1 });
        if (!cancelled) setAlbums(data.data || []);
      } catch {
        if (!cancelled) setAlbums([]);
      } finally {
        if (!cancelled) setAlbumsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Categories in small batches after hero — only admin-enabled homepage sections
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setCatsLoading(true);
      const next = {};
      try {
        for (let i = 0; i < homeCatSlugs.length; i += CAT_BATCH) {
          if (cancelled) return;
          const batch = homeCatSlugs.slice(i, i + CAT_BATCH);
          await Promise.all(
            batch.map(async (slug) => {
              try {
                const { data } = await articleService.getByCategory(slug, 1, 6);
                next[slug] = data.data || [];
              } catch {
                next[slug] = [];
              }
            })
          );
          if (!cancelled) setCategoryData({ ...next });
        }
      } finally {
        if (!cancelled) setCatsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [homeCatSlugs]);

  // Top Featured scroll: all Breaking records; fallback to latest/featured if none
  const featuredCards =
    breakingNews.length > 0
      ? breakingNews
      : [latest[0] || recentUpdated[0] || featured[0]].filter(Boolean);
  const heroId = featuredCards[0] ? String(featuredCards[0]._id) : '';
  const restLatest = latest.filter((a) => String(a._id) !== heroId);
  const sidebarLatest = restLatest.slice(0, 6);
  const importantCards = importantNews.slice(0, 10);

  const importantScroll = useHorizontalScroll({
    deps: [importantCards.length, heroLoading],
    autoplayMs: 4500,
  });

  const featuredScroll = useHorizontalScroll({
    deps: [featuredCards.length, heroLoading],
    autoplayMs: 5000,
  });

  return (
    <>
      <Helmet>
        <title>The Great India News - Latest Tamil News</title>
        <meta
          name="description"
          content="Latest Tamil news from Tamil Nadu, India and World. Breaking news, politics, sports, cinema and more."
        />
      </Helmet>

      <div className="container-news py-6">
        <Advertisement position="homepage_top" className="mb-6" />
        <AdSenseSlot location="homepage" page="home" className="mb-6" />
        <AdSenseSlot location="homepage_top" page="home" className="mb-6" />

        {heroLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            <div className="lg:col-span-2 skeleton h-96 rounded-xl" />
            <div className="space-y-4">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            {/* Top Featured — full-width cards on mobile (no side peek/clip) */}
            <div className="lg:col-span-2 min-w-0 w-full overflow-hidden">
              {featuredCards.length > 0 && (
                <section className="relative w-full max-w-full" aria-label="Featured articles">
                  <div
                    ref={featuredScroll.ref}
                    className="flex w-full overflow-x-auto overscroll-x-contain scroll-smooth snap-x snap-mandatory scrollbar-hide touch-pan-x select-none"
                    style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
                  >
                    {featuredCards.map((article, i) => (
                      <div
                        key={article._id}
                        data-hscroll-item
                        className="shrink-0 w-full min-w-full max-w-full basis-full snap-start snap-always box-border"
                      >
                        <FeaturedNews article={article} priority={i === 0} />
                      </div>
                    ))}
                  </div>

                  {featuredCards.length > 1 && (
                    <div
                      className="mt-3 sm:mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-2"
                      role="tablist"
                      aria-label="Featured slides"
                    >
                      {featuredCards.map((article, i) => {
                        const active = i === featuredScroll.pageIndex;
                        return (
                          <button
                            key={`hero-featured-pill-${article._id}`}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            aria-label={`Go to featured ${i + 1}`}
                            onClick={() => featuredScroll.scrollToIndex(i)}
                            className={`rounded-full transition-all duration-300 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-lime-400/60 ${
                              active
                                ? 'h-1.5 w-7 sm:w-8 bg-lime-400'
                                : 'h-1.5 w-4 sm:w-5 bg-stone-300/90 hover:bg-stone-400/90'
                            }`}
                          />
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
            <div className="space-y-6">
              <LatestNews articles={sidebarLatest} />
              <PopularNews articles={popular} />
            </div>
          </div>
        )}

        {!heroLoading && importantCards.length > 0 && (
          <section className="mb-8 relative">
            <div className="mb-4">
              <h2 className="text-lg sm:text-xl font-bold text-news-dark font-tamil">
                முக்கிய செய்திகள்
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Important news</p>
            </div>
            <div
              ref={importantScroll.ref}
              className="flex gap-3 overflow-x-auto overscroll-x-contain pb-2 snap-x snap-mandatory scrollbar-hide touch-pan-x select-none"
              style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
            >
              {importantCards.map((article) => (
                <div
                  key={article._id}
                  data-hscroll-item
                  className="shrink-0 w-[85%] max-w-[18rem] sm:w-[48%] sm:max-w-none lg:w-[calc(25%-0.75rem)] snap-start"
                >
                  <NewsCard article={article} hideExcerpt fullTitle />
                </div>
              ))}
            </div>
            {importantScroll.pageCount > 1 && (
              <div
                className="mt-4 flex items-center justify-center gap-2"
                role="tablist"
                aria-label="Important news slides"
              >
                {Array.from({ length: importantScroll.pageCount }).map((_, i) => {
                  const active = i === importantScroll.pageIndex;
                  return (
                    <button
                      key={`important-pill-${i}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-label={`Go to news ${i + 1}`}
                      onClick={() => importantScroll.scrollToIndex(i)}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        active
                          ? 'w-8 bg-lime-400 shadow-sm'
                          : 'w-5 bg-slate-300/80 dark:bg-slate-500/60 hover:bg-slate-400/80'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </section>
        )}

        <Advertisement position="homepage_middle" className="mb-8" />
        <AdSenseSlot location="homepage_middle" page="home" className="mb-8" />

        <LazyMount minHeight={220}>
          <Suspense fallback={<SectionFallback h={220} />}>
            <YoutubeVideoSlider />
          </Suspense>
        </LazyMount>

        <LazyMount minHeight={180}>
          <Suspense fallback={<SectionFallback h={180} />}>
            <InstagramPostsSection />
          </Suspense>
        </LazyMount>

        <div className="w-full min-w-0">
          <CategoryScrollSection />
        </div>
        <div className="w-full min-w-0">
          <FeaturePortalCards />
        </div>

        <div className="w-full min-w-0">
          <CategoryDeckSection />
        </div>

        <LazyMount minHeight={360} rootMargin="280px">
          <Suspense fallback={<SectionFallback h={360} />}>
            <div className="mb-8">
              <ExploreAlbumsSection albums={albums} loading={albumsLoading} />
            </div>
          </Suspense>
        </LazyMount>

        <LazyMount minHeight={420}>
          <Suspense fallback={<SectionFallback h={420} />}>
            <DistrictNews />
          </Suspense>
        </LazyMount>

        <div className="w-full min-w-0">
          <FeaturePortalCards />
        </div>

        {homeCatSlugs.map((slug) => (
          <LazyMount key={slug} minHeight={200} rootMargin="240px">
            <CategorySection
              title={CATEGORY_TITLES[slug]}
              slug={slug}
              articles={categoryData[slug]}
              loading={catsLoading && !categoryData[slug]}
            />
          </LazyMount>
        ))}

        <LazyMount minHeight={420} rootMargin="320px">
          <Suspense fallback={<SectionFallback h={420} />}>
            <GovernmentNotificationsSection />
          </Suspense>
        </LazyMount>

        <LazyMount minHeight={280}>
          <Suspense fallback={<SectionFallback h={280} />}>
            <GoogleNewsSection />
          </Suspense>
        </LazyMount>
      </div>
    </>
  );
};

export default Home;
