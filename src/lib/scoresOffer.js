/**
 * Article meta descriptions: half the articles open their description with a
 * one-sentence offer of the reader's own five scores; the other half keep the
 * plain description as a control. The split hangs on the slug alone (even
 * character-code sum = treated) and must stay stable while the two halves are
 * being compared, so do not change the rule or the sentence placement without
 * restarting the measurement window.
 */
export function isTreatedSlug(slug) {
  if (!slug) return false
  let sum = 0
  for (let i = 0; i < slug.length; i += 1) sum += slug.charCodeAt(i)
  return sum % 2 === 0
}

/**
 * Returns the meta-description text for an article page: the offer sentence
 * followed by the article's own description on treated slugs, the plain
 * description otherwise. Only the <meta name="description"> uses this;
 * Open Graph, Twitter and JSON-LD keep the plain description.
 */
export function withScoresOffer(description, slug, offer) {
  if (!isTreatedSlug(slug) || !offer) return description
  return description ? `${offer} ${description}` : offer
}
