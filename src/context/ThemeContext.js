// src/context/ThemeContext.js

import React, { createContext, useState, useEffect } from 'react';

// Create the ThemeContext
export const ThemeContext = createContext();

// Create the ThemeProvider component
export const ThemeProvider = ({ children }) => {
  const normalizeTheme = (value) => {
    if (value === 'light' || value === 'dark') return value;
    if (value === 'light-theme') return 'light';
    if (value === 'dark-theme') return 'dark';
    return null;
  };

  // Function to get the initial theme from localStorage or default to 'dark'
  const getInitialTheme = () => {
    const savedTheme = normalizeTheme(localStorage.getItem('theme'));
    return savedTheme || 'dark';
  };

  const [theme, setTheme] = useState(getInitialTheme());

  // Apply theme markers to both html and body for consistent CSS variable resolution
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;

    html.classList.remove('light-theme', 'dark-theme', 'light-theme-theme', 'dark-theme-theme');
    body.classList.remove('light-theme', 'dark-theme', 'light-theme-theme', 'dark-theme-theme');

    html.classList.add(`${theme}-theme`);
    body.classList.add(`${theme}-theme`);

    html.setAttribute('data-theme', theme);
    body.setAttribute('data-theme', theme);

    localStorage.setItem('theme', theme);
  }, [theme]);

  // Function to toggle the theme
  const toggleTheme = () => {
    setTheme((prevTheme) => {
      const newTheme = prevTheme === 'light' ? 'dark' : 'light';
      return newTheme;
    });
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
