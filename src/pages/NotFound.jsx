import { Link } from "react-router-dom";

function NotFound() {
  return (
    <main className="ds-page flex min-h-[calc(100vh-120px)] items-center justify-center">
      <section
        className="ds-card w-full max-w-lg p-8 text-center sm:p-12"
        aria-labelledby="not-found-title"
      >
        <p className="inline-block rounded-full bg-blue-50 px-3.5 py-1 text-[13px] font-bold tracking-widest text-primary">
          404
        </p>
        <h1
          id="not-found-title"
          className="mt-4 text-3xl font-black text-text-primary"
        >
          Page Not Found
        </h1>
        <p className="mx-auto mt-3 max-w-[25rem] leading-7 text-text-secondary">
          Sorry, the page you are looking for does not exist or may have been moved.
        </p>
        <div className="mt-6 flex justify-center">
          <Link
            to="/"
            className="inline-flex h-12 items-center justify-center rounded-xl bg-primary px-5 font-black text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Back to Homepage
          </Link>
        </div>
      </section>
    </main>
  );
}

export default NotFound;
