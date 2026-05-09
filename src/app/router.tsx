import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { FeatureErrorBoundary } from './error/FeatureErrorBoundary';
import { RouteFallback } from './ui/RouteFallback';

/**
 * Route-level code splitting. Each feature ships its own chunk so a load
 * failure in one feature does not prevent the others from rendering.
 */
const HomePage = lazy(() =>
  import('@features/home').then((m) => ({ default: m.HomePage })),
);
const ReviewPage = lazy(() =>
  import('@features/review').then((m) => ({ default: m.ReviewPage })),
);

export function AppRouter(): JSX.Element {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <FeatureErrorBoundary featureName="Home">
            <Suspense fallback={<RouteFallback label="Loading home…" />}>
              <HomePage />
            </Suspense>
          </FeatureErrorBoundary>
        }
      />
      <Route
        path="/review/:projectId"
        element={
          <FeatureErrorBoundary featureName="Review">
            <Suspense fallback={<RouteFallback label="Loading review…" />}>
              <ReviewPage />
            </Suspense>
          </FeatureErrorBoundary>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
