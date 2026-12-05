import { useState } from "react";
import { useNavigate } from "react-router-dom";

function SearchBar({ className = "", onSearch }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmedQuery = query.trim();
    navigate(
      trimmedQuery
        ? `/products?search=${encodeURIComponent(trimmedQuery)}`
        : "/products",
    );
    onSearch?.();
  };

  return (
    <form
      className={`flex h-11 min-w-0 flex-1 items-center overflow-hidden rounded-lg border border-slate-200 bg-white transition focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-100 ${className}`.trim()}
      role="search"
      onSubmit={handleSubmit}
    >
      <label className="sr-only" htmlFor="store-search-input">
        Search products
      </label>
      <input
        id="store-search-input"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search products..."
        className="h-full min-w-0 flex-1 border-0 bg-transparent px-3 text-sm text-slate-900 outline-none placeholder:text-slate-500"
      />
      <button className="flex h-full w-11 shrink-0 items-center justify-center bg-blue-600 text-white transition hover:bg-blue-700" type="submit" aria-label="Search">
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
      </button>
    </form>
  );
}

export default SearchBar;
