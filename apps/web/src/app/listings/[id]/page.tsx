import { notFound } from 'next/navigation';
import { loadPublicDetail } from '../../../features/detail/public-detail.server';
import {
  detailMetadata,
  sellerMarker,
} from '../../../features/detail/detail-model';
import { DetailUnavailable } from '../../../features/detail/detail-state';
import { VehicleDetail } from '../../../features/detail/vehicle-detail';
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadPublicDetail('VEHICLE', id);
  return result.status === 'ready'
    ? detailMetadata(result.listing)
    : {
        title: 'Объявление недоступно — Automotive Marketplace',
        robots: { index: false },
      };
}
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadPublicDetail('VEHICLE', id);
  if (result.status === 'not-found') notFound();
  if (result.status !== 'ready') return <DetailUnavailable />;
  const { listing } = result;
  if (listing.type !== 'VEHICLE') notFound();
  return (
    <VehicleDetail
      listing={listing}
      sellerIdentity={await sellerMarker(listing.id, listing.seller.id)}
    />
  );
}
