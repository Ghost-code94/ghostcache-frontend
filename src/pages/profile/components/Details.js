import React from 'react';

function DetailRow({ label, value }) {
  if (!value) return null;

  return (
    <div className="profile-detail-row">
      <div className="profile-detail-label">{label}</div>
      <div className="profile-detail-value">{value}</div>
    </div>
  );
}

export default function Details({ data }) {
  return (
    <div className="profile-details">
      <DetailRow label="Email" value={data.email} />
      <DetailRow label="First Name" value={data.firstName} />
      <DetailRow label="Last Name" value={data.lastName} />
      <DetailRow label="Bio" value={data.bio} />
    </div>
  );
}
