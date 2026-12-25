<script lang="ts">
  import { identity } from "./identity";
</script>

<div class="shell">
  <header>
    <h1>{identity.name}</h1>
    <p>{identity.tagline}</p>
  </header>

  <main>
    <p>
      This is the application foundation. Manuscript editing, page rendering and
      PDF export are not available yet.
    </p>
  </main>

  <footer>{identity.developer} · Version {identity.version}</footer>
</div>

<style>
  .shell {
    display: grid;
    grid-template-rows: auto 1fr auto;
    min-height: 100vh;
  }

  header,
  main,
  footer {
    padding: 1rem 1.5rem;
  }

  header {
    border-bottom: 1px solid GrayText;
  }

  h1 {
    margin: 0;
    font-size: 1.25rem;
  }

  header p {
    margin: 0;
  }

  footer {
    border-top: 1px solid GrayText;
    font-size: 0.875rem;
  }
</style>
