window.FibaPublicApi = {
  async readJson(response) {
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      throw new Error("The PHP form endpoint did not return JSON. Check that XAMPP is serving the FIBA project.");
    }

    try {
      return await response.json();
    } catch {
      throw new Error("The PHP form endpoint returned an invalid response. Check the Apache error log and try again.");
    }
  },
};
