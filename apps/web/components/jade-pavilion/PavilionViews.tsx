"use client";

import dynamic from "next/dynamic";

// Keep profile controls, account SDK and full wardrobe out of catalogue entry.
// Server-side rendering stays enabled for each selected view.
export const MemberJadePavilion = dynamic(() => import("./MemberJadePavilion").then(m => m.MemberJadePavilion));
export const JadePavilionExperience = dynamic(() => import("./JadePavilionExperience").then(m => m.JadePavilionExperience));
export const SharedProfile = dynamic(() => import("./ProfileAccess").then(m => m.SharedProfile));
export const ReviewContributions = dynamic(() => import("./ReviewContributions").then(m => m.ReviewContributions));
