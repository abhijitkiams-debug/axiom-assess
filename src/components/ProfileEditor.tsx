"use client";
import { useState } from "react";
import type { Profile } from "@/lib/profile";
import { ProfileForm, type Review } from "@/components/ProfileForm";
import { ResumeUpload, type ResumeInfo } from "@/components/ResumeUpload";

/** Connects a resume upload's suggestions/note to the profile form, so the server page stays simple. */
export function ProfileEditor({ userId, resume, initial }: { userId: string; resume: ResumeInfo; initial: Profile }) {
  const [review, setReview] = useState<Review>();
  return (
    <>
      <ResumeUpload userId={userId} current={resume} onResult={(r) => setReview((v) => ({ id: (v?.id ?? 0) + 1, ...r }))} />
      <ProfileForm initial={initial} review={review} />
    </>
  );
}
