<script lang="ts">
  import Notices from "../lib/nav/shell/Notices.svelte";

  // Notices が決める余白を、テストから読めるように出す(data-space)
  let space = $state(0);
</script>

<div data-space={space}></div>
<Notices bind:space />
