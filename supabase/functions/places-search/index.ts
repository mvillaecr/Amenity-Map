import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Goog-Key",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const googleKey = req.headers.get("X-Goog-Key");
    if (!googleKey) {
      return new Response(JSON.stringify({ error: "Missing X-Goog-Key header" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const url = new URL(req.url);
    const ll = url.searchParams.get("ll");
    const radius = url.searchParams.get("radius");
    const types = url.searchParams.get("types");
    const excludedTypes = url.searchParams.get("excludedTypes");

    if (!ll || !radius || !types) {
      return new Response(JSON.stringify({ error: "Missing params: ll, radius, types" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const [lat, lng] = ll.split(",").map(Number);
    const includedTypes = types.split(",").filter(Boolean);

    const body: Record<string, unknown> = {
      includedTypes,
      locationRestriction: {
        circle: {
          center: { latitude: lat, longitude: lng },
          radius: Number(radius),
        },
      },
      maxResultCount: 20,
    };

    if (excludedTypes) {
      body.excludedPrimaryTypes = excludedTypes.split(",").filter(Boolean);
    }

    console.log("Google Places request:", JSON.stringify(body));

    const gRes = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "X-Goog-Api-Key": googleKey,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const text = await gRes.text();
    console.log("Google Places status:", gRes.status, "body:", text.slice(0, 400));

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return new Response(JSON.stringify({ error: "Non-JSON from Google", raw: text.slice(0, 200) }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify(data), {
      status: gRes.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("places-search error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
