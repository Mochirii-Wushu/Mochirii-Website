import { Phrase } from "@/components/locale/Locale";
import Image from "next/image";
import {
  HEADER_GUILD_PROFILES,
  type OfficialGuildProfile,
} from "@/lib/public-urls";

type OfficialGuildProfilesProps = {
  placement: "header" | "mobile";
  onNavigate?: () => void;
};

const placementLabels: Record<OfficialGuildProfilesProps["placement"], string> = {
  header: "Official Mōchirīī social profiles in the Guild menu",
  mobile: "Official Mōchirīī social profiles in the mobile menu",
};

function OfficialGuildProfileLink({
  profile,
  onNavigate,
}: {
  profile: OfficialGuildProfile;
  onNavigate?: () => void;
}) {
  return (
    <a
      className="official-profile-link"
      href={profile.href}
      onClick={onNavigate}
      referrerPolicy="no-referrer"
      data-official-profile={profile.id}
      data-has-mark={profile.markAsset ? "true" : "false"}
    >
      {profile.markAsset ? (
        <span className="official-profile-mark" aria-hidden="true">
          <Image
            src={profile.markAsset}
            alt=""
            width={24}
            height={24}
            sizes="24px"
            unoptimized
          />
        </span>
      ) : null}
      <span className="official-profile-copy">
        {profile.markAsset ? (
          <span className="sr-only">{profile.label}</span>
        ) : (
          <span className="official-profile-platform">{profile.label}</span>
        )}
        <span className="official-profile-account">{profile.accountLabel}</span>
      </span>
      <span className="official-profile-external" aria-hidden="true">↗</span>
      <span className="sr-only"> external profile</span>
    </a>
  );
}

export function OfficialGuildProfiles({ placement, onNavigate }: OfficialGuildProfilesProps) {
  const profiles = HEADER_GUILD_PROFILES;

  return (
    <div
      className={`official-profiles official-profiles--${placement}`}
      role="group"
      aria-label={placementLabels[placement]}
      data-official-profiles={placement}
    >
      {placement === "header" ? (
        <div className="official-profiles-title"><Phrase id="Official Social Profiles" /></div>
      ) : null}
      <ul className="official-profile-list">
        {profiles.map((profile) => (
          <li key={profile.id}>
            <OfficialGuildProfileLink profile={profile} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    </div>
  );
}
