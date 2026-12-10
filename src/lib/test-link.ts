/** test-link: a link HR forwards to one college's students. It grants nothing; sign-in and assignment still decide. */
export const testLinkUrl = (origin: string, testId: string, collegeCode?: string) =>
  `${origin}/me/assessments/${testId}${collegeCode ? `?college=${encodeURIComponent(collegeCode)}` : ""}`;

/** A known link college (null = unknown or no code, ignored) the student isn't from, or isn't assigned this test through. */
export const linkMismatch = (linkCollege: { id: string } | null, userCollegeId: string | null, canTake: boolean) =>
  !!linkCollege && (userCollegeId !== linkCollege.id || !canTake);
