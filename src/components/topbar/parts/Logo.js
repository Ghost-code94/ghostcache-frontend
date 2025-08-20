// src/components/topbar/parts/Logo.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import logo from '../../../assets/ghostcachelogo_new.png';

export default function Logo() {
  return (
    <div className="logo">
      <Link to="/dashboard">
        <img src={logo} alt="MyApp Logo" />
      </Link>
    </div>
  );
}
