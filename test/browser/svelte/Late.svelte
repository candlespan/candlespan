<script lang="ts">
  let count = $state(0);
  const text = $derived.by(() => {
    if (count === 1) {
      throw new Error('a late one');
    }
    return `count ${count}`;
  });
</script>

<button type="button" onclick={() => count++}>{text}</button>
