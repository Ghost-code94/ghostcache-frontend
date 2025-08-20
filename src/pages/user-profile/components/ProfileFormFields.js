import React from 'react';

export default function ProfileFormFields({ profile, errors, onChange }) {
  return (
    <>
      <div className="form-group">
        <label htmlFor="firstName">
          First Name<span className="required">*</span>:
        </label>
        <input
          type="text"
          id="firstName"
          name="firstName"
          value={profile.firstName}
          onChange={onChange}
          aria-required="true"
          aria-invalid={errors.firstName ? 'true' : 'false'}
          placeholder="Enter your first name"
        />
        {errors.firstName && <span className="error">{errors.firstName}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="lastName">
          Last Name<span className="required">*</span>:
        </label>
        <input
          type="text"
          id="lastName"
          name="lastName"
          value={profile.lastName}
          onChange={onChange}
          aria-required="true"
          aria-invalid={errors.lastName ? 'true' : 'false'}
          placeholder="Enter your last name"
        />
        {errors.lastName && <span className="error">{errors.lastName}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="phoneNumber">Phone Number:</label>
        <input
          type="text"
          id="phoneNumber"
          name="phoneNumber"
          value={profile.phoneNumber}
          onChange={onChange}
          placeholder="+1234567890"
          aria-invalid={errors.phoneNumber ? 'true' : 'false'}
        />
        {errors.phoneNumber && <span className="error">{errors.phoneNumber}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="address">Address:</label>
        <input
          type="text"
          id="address"
          name="address"
          value={profile.address}
          onChange={onChange}
          placeholder="Enter your address"
        />
      </div>

      <div className="form-group">
        <label htmlFor="dateOfBirth">Date of Birth:</label>
        <input
          type="date"
          id="dateOfBirth"
          name="dateOfBirth"
          value={profile.dateOfBirth}
          onChange={onChange}
        />
      </div>

      <div className="form-group">
        <label htmlFor="bio">Bio:</label>
        <textarea
          id="bio"
          name="bio"
          value={profile.bio}
          onChange={onChange}
          placeholder="Tell us something about yourself..."
          rows="4"
        />
      </div>
    </>
  );
}
