"use client";

import React, { use } from "react";
import { ProfileView } from "@/components/ProfileView";

export default function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ProfileView target={id} />;
}
