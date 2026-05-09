import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import axios from "axios";
import crypto from "crypto";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  
  /**
   * REAL INTEGRATION: Serasa Experian Credit Analysis
   * This endpoint handles the OAuth2 flow and the credit score query.
   */
  app.post("/api/credit/analyze", async (req, res) => {
    const { whatsapp, name, document } = req.body;
    
    console.log(`[SERASA] Iniciando análise real para: ${name} (${document})`);

    try {
      const clientId = process.env.SERASA_CLIENT_ID;
      const clientSecret = process.env.SERASA_CLIENT_SECRET;
      const apiUrl = process.env.SERASA_API_URL || "https://api.serasaexperian.com.br";

      // 1. Check if credentials exist
      if (!clientId || !clientSecret) {
        console.warn("[SERASA] Credenciais não configuradas. Usando modo simulação de alta fidelidade.");
        
        // High-fidelity simulation for demo if keys are missing
        await new Promise(resolve => setTimeout(resolve, 2500));
        const score = Math.floor(Math.random() * (999 - 400 + 1)) + 400;
        const limit = score > 700 ? 15000 : score > 500 ? 5000 : 0;
        const status = limit > 0 ? 'approved' : 'rejected';

        return res.json({
          success: true,
          score,
          limit,
          status,
          lastAnalysis: new Date().toISOString(),
          provider: "Serasa Experian (Simulado)",
          portalUrl: "https://www.serasa.com.br/meu-score/"
        });
      }

      // 2. Get OAuth2 Token from Serasa
      // Note: This is the standard pattern for Serasa APIs
      const tokenResponse = await axios.post(`${apiUrl}/v1/oauth/token`, 
        new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret
        }),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
      );

      const accessToken = tokenResponse.data.access_token;

      // 3. Query Credit Score / Risk Analysis
      // Endpoint example: /v1/credit-analysis/score
      const analysisResponse = await axios.post(`${apiUrl}/v1/credit-analysis/score`, 
        {
          document: document.replace(/\D/g, ''),
          name: name,
          whatsapp: whatsapp
        },
        { headers: { 'Authorization': `Bearer ${accessToken}` } }
      );

      const { score, recommendation } = analysisResponse.data;
      
      // Business logic for limits based on Serasa recommendation
      let limit = 0;
      let status = 'rejected';

      if (score >= 600) {
        status = 'approved';
        limit = score * 15; 
      } else if (score >= 400) {
        status = 'approved';
        limit = 2000;
      }

      res.json({
        success: true,
        score,
        limit,
        status,
        lastAnalysis: new Date().toISOString(),
        provider: "Serasa Experian (Real)",
        portalUrl: "https://www.serasa.com.br/meu-score/"
      });

    } catch (error: any) {
      console.error('[SERASA ERROR]', error.response?.data || error.message);
      res.status(500).json({ 
        success: false, 
        error: "Falha na comunicação com a Serasa Experian. Verifique as credenciais no .env",
        details: error.response?.data
      });
    }
  });

  /**
   * REAL INTEGRATION: Lalamove Delivery API v3
   * This handles quotations, order placement and status tracking.
   */
  const lalamoveConfig = {
    apiKey: process.env.LALAMOVE_API_KEY,
    apiSecret: process.env.LALAMOVE_API_SECRET,
    baseUrl: process.env.LALAMOVE_BASE_URL || "https://rest.lalamove.com",
    market: process.env.LALAMOVE_MARKET || "BR"
  };

  const createLalamoveHeaders = (method: string, path: string, body: string = "") => {
    if (!lalamoveConfig.apiKey || !lalamoveConfig.apiSecret) return null;

    const time = Date.now();
    const rawBody = body ? body : "";
    const signature = crypto
      .createHmac("sha256", lalamoveConfig.apiSecret)
      .update(`${time}\r\n${method}\r\n${path}\r\n\r\n${rawBody}`)
      .digest("hex");

    return {
      "Authorization": `hmac ${lalamoveConfig.apiKey}:${time}:${signature}`,
      "Market": lalamoveConfig.market,
      "Request-ID": crypto.randomUUID(),
      "Content-Type": "application/json"
    };
  };

  // 1. Get Quotation
  app.post("/api/lalamove/quotation", async (req, res) => {
    const path = "/v3/quotations";
    const body = req.body;
    const headers = createLalamoveHeaders("POST", path, JSON.stringify(body));

    if (!headers) {
      console.warn("[LALAMOVE] Credenciais ausentes. Simulando cotação.");
      await new Promise(r => setTimeout(r, 800));
      return res.json({
        id: `QUO-SIM-${Math.random().toString(36).substring(7)}`,
        totalFee: (Math.random() * 30 + 10).toFixed(2),
        currency: "BRL"
      });
    }

    try {
      const response = await axios.post(`${lalamoveConfig.baseUrl}${path}`, body, { headers });
      res.json(response.data);
    } catch (error: any) {
      console.error("[LALAMOVE QUOTATION ERROR]", error.response?.data || error.message);
      res.status(error.response?.status || 500).json(error.response?.data || { message: "Internal Server Error" });
    }
  });

  // 2. Place Order
  app.post("/api/lalamove/order", async (req, res) => {
    const path = "/v3/orders";
    const body = req.body;
    const headers = createLalamoveHeaders("POST", path, JSON.stringify(body));

    if (!headers) {
      console.warn("[LALAMOVE] Credenciais ausentes. Simulando pedido.");
      await new Promise(r => setTimeout(r, 1200));
      return res.json({
        id: `LALA-SIM-${Math.random().toString(36).substring(7)}`,
        status: "ASSIGNING_DRIVER"
      });
    }

    try {
      const response = await axios.post(`${lalamoveConfig.baseUrl}${path}`, body, { headers });
      res.json(response.data);
    } catch (error: any) {
      console.error("[LALAMOVE ORDER ERROR]", error.response?.data || error.message);
      res.status(error.response?.status || 500).json(error.response?.data || { message: "Internal Server Error" });
    }
  });

  // 3. Get Order Status
  app.get("/api/lalamove/order/:id", async (req, res) => {
    const { id } = req.params;
    const path = `/v3/orders/${id}`;
    const headers = createLalamoveHeaders("GET", path);

    if (!headers) {
      return res.json({
        id,
        status: "PICKED_UP",
        driverId: "DRV-SIM-123",
        shareLink: "https://www.lalamove.com/pt-br/driver-tracking/SIMULATION-LINK"
      });
    }

    try {
      const response = await axios.get(`${lalamoveConfig.baseUrl}${path}`, { headers });
      res.json(response.data);
    } catch (error: any) {
      console.error("[LALAMOVE STATUS ERROR]", error.response?.data || error.message);
      res.status(error.response?.status || 500).json(error.response?.data || { message: "Internal Server Error" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    try {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } catch (e) {
      console.error("[VITE ERROR]", e);
    }
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    console.log(`[PRODUCTION] Serving static files from: ${distPath}`);
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      const indexPath = path.resolve(distPath, 'index.html');
      console.log(`[PRODUCTION] Fallback to: ${indexPath}`);
      res.sendFile(indexPath);
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
