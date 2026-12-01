import React from "react";

export default function BrandMark({ className = "w-8 h-8" }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 36 36"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#181C23" />
      <rect x="7" y="11" width="22" height="1.8" rx="0.9" fill="#464E5F" />
      <rect x="7" y="17.1" width="22" height="1.8" rx="0.9" fill="#464E5F" />
      <rect x="7" y="23.2" width="22" height="1.8" rx="0.9" fill="#464E5F" />
      <rect x="13.5" y="7.5" width="2.5" height="21" rx="1.25" fill="#E8EBF0" />
      <circle cx="23" cy="18" r="4" fill="#C6F432" />
    </svg>
  );
}
