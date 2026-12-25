import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  MessageSquarePlus,
  Pencil,
  Star,
  Trash2
} from "lucide-react";

const RATING_LABELS = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Loved it"
};

function getTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts === "object" && ts !== null && "toDate" in ts && typeof ts.toDate === "function") {
    return ts.toDate().getTime();
  }
  if (typeof ts === "object" && ts !== null && "seconds" in ts) {
    return Number(ts.seconds) * 1000;
  }
  if (ts instanceof Date) {
    return ts.getTime();
  }
  return 0;
}

function formatReviewDate(ts) {
  const ms = getTimestampMs(ts);
  if (!ms) return "Just now";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(new Date(ms));
}

function getInitials(name) {
  const parts = (name || "D").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] || "D").slice(0, 2).toUpperCase();
}

const RestaurantReviewsSection = ({
  restaurant,
  user,
  reviews,
  loadingReviews,
  onSignIn,
  onSubmitReview,
  onDeleteReview
}) => {
  const existingUserReview = useMemo(
    () => (user ? reviews.find((r) => r.userId === user.uid || r.id === user.uid) || null : null),
    [reviews, user]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [draftRating, setDraftRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [draftComment, setDraftComment] = useState("");
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setDraftRating(0);
    setHoverRating(0);
    setDraftComment("");
    setFormError(null);
  }, [restaurant?.id]);

  const sortedReviews = useMemo(() => {
    return [...reviews].sort((a, b) => {
      if (user) {
        if (a.userId === user.uid && b.userId !== user.uid) return -1;
        if (b.userId === user.uid && a.userId !== user.uid) return 1;
      }
      return getTimestampMs(b.updatedAt || b.createdAt) - getTimestampMs(a.updatedAt || a.createdAt);
    });
  }, [reviews, user]);

  const reviewStats = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    for (const r of reviews) {
      const val = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 0)));
      counts[val] += 1;
      sum += val;
    }
    const baseCount = Number(restaurant?.ratingCount || 0);
    const baseRating = Number(restaurant?.rating || 0);
    const combinedCount = baseCount + reviews.length;
    const blendedAvg = combinedCount > 0
      ? (baseRating * baseCount + sum) / combinedCount
      : baseRating;
    const customerAvg = reviews.length > 0 ? sum / reviews.length : 0;
    return {
      counts,
      totalReviews: reviews.length,
      customerAvg,
      blendedAvg,
      combinedCount
    };
  }, [reviews, restaurant?.rating, restaurant?.ratingCount]);

  const startEditing = () => {
    if (!existingUserReview) return;
    setDraftRating(Number(existingUserReview.rating || 5));
    setDraftComment(existingUserReview.comment || "");
    setHoverRating(0);
    setFormError(null);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setDraftRating(0);
    setHoverRating(0);
    setDraftComment("");
    setFormError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);
    if (!user) {
      onSignIn();
      return;
    }
    if (draftRating < 1 || draftRating > 5) {
      setFormError("Please select a star rating between 1 and 5.");
      return;
    }
    const cleanComment = draftComment.trim();
    if (cleanComment.length < 3) {
      setFormError("Please write a short review of at least 3 characters.");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitReview(restaurant.id, {
        rating: draftRating,
        comment: cleanComment,
        isUpdate: Boolean(existingUserReview)
      });
      setIsEditing(false);
      setDraftRating(0);
      setHoverRating(0);
      setDraftComment("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unable to publish review. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !existingUserReview) return;
    setFormError(null);
    setDeleting(true);
    try {
      await onDeleteReview(restaurant.id);
      setIsEditing(false);
      setDraftRating(0);
      setDraftComment("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unable to delete review.");
    } finally {
      setDeleting(false);
    }
  };

  const showForm = Boolean(user) && (!existingUserReview || isEditing);
  const activeStarValue = hoverRating || draftRating;

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* Rating Overview & Breakdown */}
      <div className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#14161B] border border-neutral-200 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
        <div className="sm:col-span-4 space-y-1.5 sm:border-r sm:border-neutral-200 dark:sm:border-neutral-800 sm:pr-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#24963F] text-white text-lg font-extrabold tabular-nums">
              {reviewStats.blendedAvg.toFixed(1)}
              <Star className="w-4 h-4 fill-current" />
            </span>
            <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
              Overall Rating
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {reviewStats.combinedCount.toLocaleString("en-IN")} total ratings
            {reviewStats.totalReviews > 0
              ? ` · ${reviewStats.totalReviews} verified diner ${reviewStats.totalReviews === 1 ? "review" : "reviews"} (${reviewStats.customerAvg.toFixed(1)} ★)`
              : ""}
          </p>
        </div>

        <div className="sm:col-span-8 space-y-1.5">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = reviewStats.counts[star];
            const pct = reviewStats.totalReviews > 0 ? Math.round((count / reviewStats.totalReviews) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-2.5 text-xs">
                <span className="w-8 font-semibold text-neutral-700 dark:text-neutral-300 tabular-nums inline-flex items-center gap-0.5">
                  {star}
                  <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                </span>
                <div className="flex-1 h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#24963F] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Write / Edit Review Panel */}
      {!user ? (
        <div className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
              Visited or ordered from {restaurant.name}?
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              Sign in to submit a star rating and share your dining review with other customers.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
            Sign in to Review
          </button>
        </div>
      ) : showForm ? (
        <form
          onSubmit={handleSubmit}
          className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                {isEditing ? `Edit your review for ${restaurant.name}` : `Rate & review ${restaurant.name}`}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Your rating helps other diners pick their next meal
              </p>
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Select star rating">
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = star <= activeStarValue;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => {
                      setDraftRating(star);
                      setFormError(null);
                    }}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    aria-label={`Rate ${star} ${star === 1 ? "star" : "stars"}`}
                    aria-pressed={draftRating === star}
                    className="p-1.5 rounded-lg hover:scale-110 transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    <Star
                      className={`w-5 h-5 transition-colors ${
                        filled
                          ? "fill-amber-400 text-amber-500"
                          : "text-neutral-300 dark:text-neutral-600"
                      }`}
                    />
                  </button>
                );
              })}
              {activeStarValue > 0 && (
                <span className="ml-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200 tabular-nums whitespace-nowrap">
                  {activeStarValue}/5 · {RATING_LABELS[activeStarValue]}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`rest-review-${restaurant.id}`} className="sr-only">
              Write your restaurant review
            </label>
            <textarea
              id={`rest-review-${restaurant.id}`}
              value={draftComment}
              onChange={(e) => {
                setDraftComment(e.target.value);
                if (formError) setFormError(null);
              }}
              maxLength={500}
              rows={3}
              placeholder="Share what you loved — dishes, spice balance, portion sizes, or packaging..."
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 rounded-xl text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-brand resize-none"
            />
            <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
              <span>Minimum 3 characters · Published under {user.displayName || "Cravix Diner"}</span>
              <span className="tabular-nums">{draftComment.length}/500</span>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs font-semibold text-brand"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5">
            {isEditing && (
              <button
                type="button"
                onClick={cancelEditing}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              {submitting
                ? isEditing
                  ? "Updating..."
                  : "Submitting..."
                : isEditing
                  ? "Update Review"
                  : "Submit Review"}
            </button>
          </div>
        </form>
      ) : null}

      {/* Reviews Feed */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
            Diner Reviews ({sortedReviews.length})
          </h3>
        </div>

        {loadingReviews ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 animate-pulse space-y-2.5"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-neutral-700" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-32 rounded bg-neutral-200 dark:bg-neutral-700" />
                    <div className="h-3 w-20 rounded bg-neutral-100 dark:bg-neutral-800" />
                  </div>
                </div>
                <div className="h-8 rounded bg-neutral-100 dark:bg-neutral-800" />
              </div>
            ))}
          </div>
        ) : sortedReviews.length === 0 ? (
          <div className="py-10 px-4 rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-800 text-center space-y-1.5">
            <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
              No diner reviews yet for {restaurant.name}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Be the first to share a star rating and review above.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border-t border-neutral-200 dark:border-neutral-800">
            {sortedReviews.map((review) => {
              const isOwn = Boolean(user && review.userId === user.uid);
              const createdMs = getTimestampMs(review.createdAt);
              const updatedMs = getTimestampMs(review.updatedAt);
              const wasEdited = updatedMs > 0 && createdMs > 0 && updatedMs - createdMs > 2000;

              return (
                <article key={review.id} className="py-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-brand/10 text-brand font-bold text-xs flex items-center justify-center shrink-0">
                        {getInitials(review.authorName)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                            {review.authorName}
                          </span>
                          {isOwn && (
                            <span className="text-[11px] font-semibold text-brand">
                              · Your Review
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                          <span>{formatReviewDate(review.updatedAt || review.createdAt)}</span>
                          {wasEdited && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Edited</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#24963F] text-white text-xs font-bold tabular-nums"
                        aria-label={`Rated ${review.rating} out of 5 stars`}
                      >
                        {Number(review.rating).toFixed(0)}
                        <Star className="w-3 h-3 fill-current" />
                      </div>

                      {isOwn && !isEditing && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={startEditing}
                            aria-label="Edit your review"
                            className="p-1.5 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-[#1C1C1C] dark:hover:text-white transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleDelete}
                            disabled={deleting}
                            aria-label="Delete your review"
                            className="p-1.5 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-brand disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed break-words pl-12">
                    {review.comment}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export { RestaurantReviewsSection };
