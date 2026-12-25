/**
 * Built-in offline demo HTML pages showcasing clean parity vs hidden/spoofed structured data.
 */

export const CLEAN_PRODUCT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Apex Noise-Canceling Headphones — Acme Audio</title>
  <meta name="description" content="Wireless studio headphones with 40-hour battery life and adaptive noise cancellation.">
  <meta property="og:site_name" content="Acme Audio">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": "https://acme.example/#org",
        "name": "Acme Audio",
        "url": "https://acme.example",
        "sameAs": ["https://github.com/acme-audio"]
      },
      {
        "@type": "Product",
        "@id": "https://acme.example/apex#product",
        "name": "Apex Noise-Canceling Headphones",
        "description": "Wireless studio headphones with 40-hour battery life and adaptive noise cancellation.",
        "brand": { "@id": "https://acme.example/#org" },
        "subjectOf": { "@id": "https://acme.example/apex#breadcrumb" },
        "offers": {
          "@type": "Offer",
          "price": "249.00",
          "priceCurrency": "USD"
        },
        "aggregateRating": {
          "@type": "AggregateRating",
          "ratingValue": "4.8",
          "reviewCount": "142"
        }
      },
      {
        "@type": "BreadcrumbList",
        "@id": "https://acme.example/apex#breadcrumb",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://acme.example/" },
          { "@type": "ListItem", "position": 2, "name": "Headphones", "item": "https://acme.example/headphones" }
        ]
      },
      {
        "@type": "FAQPage",
        "@id": "https://acme.example/apex#faq",
        "about": { "@id": "https://acme.example/apex#product" },
        "mainEntity": [
          {
            "@type": "Question",
            "name": "How long does the battery last?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "The battery lasts up to 40 hours with noise cancellation enabled."
            }
          }
        ]
      }
    ]
  }
  </script>
</head>
<body>
  <nav>Home / Headphones / Apex</nav>
  <main>
    <h1>Apex Noise-Canceling Headphones</h1>
    <p>By Acme Audio. Wireless studio headphones with 40-hour battery life and adaptive noise cancellation.</p>
    <p class="price">$249.00</p>
    <p class="rating">Rated 4.8 out of 5 across 142 reviews.</p>
    <section>
      <h2>How long does the battery last?</h2>
      <p>The battery lasts up to 40 hours with noise cancellation enabled.</p>
    </section>
  </main>
</body>
</html>`;

export const SPOOFED_ARTICLE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Cloud Pricing Review — Acme Blog</title>
  <meta property="og:site_name" content="Acme Blog">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": "https://acme.example/#org",
        "name": "Completely Different Brand",
        "url": "https://acme.example"
      },
      {
        "@type": "Article",
        "@id": "https://acme.example/review#article",
        "headline": "Ultimate Enterprise Cloud Pricing Guide 2026",
        "author": { "@id": "https://acme.example/#missing-author" },
        "publisher": { "@id": "https://acme.example/#org" },
        "datePublished": "2026-12-25",
        "dateModified": "2026-12-01",
        "offers": {
          "@type": "Offer",
          "price": "19.00",
          "priceCurrency": "USD"
        },
        "aggregateRating": {
          "@type": "AggregateRating",
          "ratingValue": "4.9",
          "reviewCount": "850"
        }
      },
      {
        "@type": "FAQPage",
        "@id": "https://acme.example/review#faq",
        "mainEntity": [
          {
            "@type": "Question",
            "name": "Is there a hidden discount code?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Yes use secret promo SAVE90 for ninety percent off."
            }
          }
        ]
      }
    ]
  }
  </script>
</head>
<body>
  <main>
    <h1>Simple Cloud Pricing Notes</h1>
    <p>Published on <time datetime="2026-12-25">December 25, 2026</time>.</p>
    <p>Current list price: $99.00 per month.</p>
    <div style="display:none">
      <h2>Is there a hidden discount code?</h2>
      <p>Yes use secret promo SAVE90 for ninety percent off.</p>
    </div>
  </main>
</body>
</html>`;
