import React from 'react';

export default function Details({ data }) {
  return (
    <div className="profile-details">
      <p><strong>Email:</strong> {data.email}</p>
      {data.firstName && <p><strong>First Name:</strong> {data.firstName}</p>}
      {data.lastName &&  <p><strong>Last Name:</strong> {data.lastName}</p>}
      {data.bio &&       <p><strong>Bio:</strong> {data.bio}</p>}
      {/* Add more fields as needed */}
    </div>
  );
}
