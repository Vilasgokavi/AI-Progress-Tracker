import { weeklyReview } from '../server/weekly-review.mjs'
import { claimAiRequest } from '../server/claim-ai-request.mjs'

export default {
  fetch(request) {
    return weeklyReview(request, process.env, (req) => claimAiRequest(req, process.env))
  },
}
