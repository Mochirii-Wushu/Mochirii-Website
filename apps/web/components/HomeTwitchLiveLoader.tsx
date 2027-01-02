"use client";

import { lazy } from "react";
import "@/app/styles/public-home-twitch.css";

export const HomeTwitchLiveLoader = lazy(() => import("./HomeTwitchLive"));
