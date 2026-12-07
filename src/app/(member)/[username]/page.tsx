import { auth } from '@/auth';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getPublicProfileAction, getProfileArticlesAction } from '@/features/member/actions/profile';
import { getFollowersAction } from '@/features/member/actions/profile-follow';
import { getAuthorInfoAction } from '@/features/member/actions/follow';
import { getMemberReviewsSafe } from '@/features/member/server/reviews';
import { getPublicConsultationInfoAction } from '@/features/consultations/actions/consultation';
import { getShopProductsAction } from '@/features/shop/actions/products';
import { acceptsDonations } from '@/features/donations/server/core';
import { getPublicContributions } from '@/features/member/server/contributions';
import PublicProfileClient from '../profile/[id]/PublicProfileClient';
import ProfileCover from '@/features/member/components/ProfileCover';
import JsonLd from '@/components/shared/JsonLd';
import { SITE_NAME, SITE_URL } from '@/lib/seo';
import { profileMetadata, topTopics } from '@/lib/profile-og';

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  
  // Only handle routes starting with @
  if (!username.startsWith('%40') && !username.startsWith('@')) {
    return {};
  }

  const actualUsername = decodeURIComponent(username).substring(1);
  const data = await getPublicProfileAction(actualUsername);
  if (!data) return {};

  return profileMetadata(data.user, { topics: topTopics(data.articles) });
}

export default async function PublicProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  
  // Validation: Must start with @
  const decodedUsername = decodeURIComponent(username);
  if (!decodedUsername.startsWith('@')) {
    notFound();
  }

  const identifier = decodedUsername.substring(1);
  const session = await auth();
  const currentUserId = session?.user?.id;

  // Fetch profile data
  const data = await getPublicProfileAction(identifier);
  if (!data) notFound();
  
  const { user, totalViews, totalLikes } = data;

  // Redirect to canonical @username if accessing by ID and user has a username
  if (user.username && identifier !== user.username) {
    redirect(`/@${user.username}`);
  }

  // REDIRECT TO DASHBOARD IF OWNER
  if (currentUserId === user.id) {
    redirect('/me');
  }

  const [
    followersData, authorInfo, articlesData, consultation, products, reviews, donations, contributions
  ] = await Promise.all([
    getFollowersAction(user.id),
    getAuthorInfoAction(user.id),
    getProfileArticlesAction(user.id),
    getPublicConsultationInfoAction(user.id),
    getShopProductsAction({ sellerId: user.id }),
    getMemberReviewsSafe(user.id, currentUserId),
    acceptsDonations(user.id),
    getPublicContributions(user.id),
  ]);

  const sameAs = [
    user.facebookUrl,
    user.instagramUrl,
    user.twitterUrl,
    user.linkedinUrl,
    user.githubUrl,
    user.youtubeUrl,
    user.websiteUrl,
  ].filter(Boolean);

  const profileUrl = `${SITE_URL}/@${user.username || user.id}`;
  const topics = topTopics(data.articles);
  // ProfilePage + Person: lets search engines show the author, their handle and follower count.
  const personJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: profileUrl,
    dateCreated: user.createdAt,
    mainEntity: {
      '@type': 'Person',
      '@id': `${profileUrl}#person`,
      name: user.name,
      ...(user.username && { alternateName: `@${user.username}`, identifier: user.username }),
      ...(user.bio && { description: user.bio }),
      ...(user.image && { image: user.image }),
      url: profileUrl,
      ...(sameAs.length > 0 && { sameAs }),
      ...(topics.length > 0 && { knowsAbout: topics }),
      interactionStatistic: [
        { '@type': 'InteractionCounter', interactionType: 'https://schema.org/FollowAction', userInteractionCount: (user as { _count?: { followers?: number } })._count?.followers ?? 0 },
      ],
      agentInteractionStatistic: { '@type': 'InteractionCounter', interactionType: 'https://schema.org/WriteAction', userInteractionCount: (user as { _count?: { articles?: number } })._count?.articles ?? 0 },
      memberOf: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    },
    hasPart: data.articles.slice(0, 10).map(a => ({ '@type': 'Article', headline: a.title, url: `${SITE_URL}/article/${a.slug}`, ...(a.publishedAt && { datePublished: a.publishedAt }) })),
  };

  const articles = articlesData.data ?? [];
  const avatarUrl = user.image
    ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name ?? 'User')}&background=e2e8f0&color=0f172a`;

  const followersArr = followersData.success && followersData.data ? followersData.data : [];

  return (
    <div className="relative min-h-[calc(100vh-64px)] -mt-[64px] pb-20">
      <JsonLd data={personJsonLd} />

      <ProfileCover cover={user.coverImage} />

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-[258px] sm:pt-[348px] lg:pt-[388px]">
        <PublicProfileClient
          user={{
            ...user,
            avatarUrl,
            totalViews,
            totalLikes,
            _count: (user as any)._count || { articles: 0 },
          } as any}
          articles={articles as any}
          followers={followersArr}
          isFollowing={authorInfo?.isFollowing ?? false}
          followerCount={authorInfo?.followerCount ?? followersArr.length}
          consultation={consultation}
          products={products}
          reviews={reviews}
          acceptsDonations={donations}
          contributions={contributions}
        />
      </div>
    </div>
  );
}
