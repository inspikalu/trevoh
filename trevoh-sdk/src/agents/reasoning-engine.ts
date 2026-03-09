import { MarketContext, DecisionConstraint } from './strategy';
import OpenAI from 'openai';

export interface ReasoningResult {
  action: 'BUY' | 'SELL' | 'STAKE' | 'UNSTAKE' | 'WAIT';
  protocol: 'RAYDIUM' | 'KAMINO' | 'JUPITER';
  params: Record<string, any>;
  constraints: DecisionConstraint;
  reasoning: string;
}

export class ReasoningEngine {
  private groq?: OpenAI;

  constructor(apiKey?: string) {
    if (apiKey) {
      this.groq = new OpenAI({
        apiKey,
        baseURL: 'https://api.groq.com/openai/v1'
      });
    }
  }

  async analyze(context: MarketContext): Promise<ReasoningResult> {
    if (this.groq) {
      console.log(`[ReasoningEngine] Requesting LIVE AI analysis from Groq (Llama 3.3)...`);
      try {
        const result = await this.performAnalysis(this.groq, "llama-3.3-70b-versatile", context);
        if (result) return result;
      } catch (e: any) {
        console.warn(`[ReasoningEngine] Groq Analysis failed: ${e.message}`);
      }
    }

    console.warn(`[ReasoningEngine] AI analysis unavailable or failed. Falling back to simulation.`);
    return this.simulateReasoning(context);
  }

  private async performAnalysis(client: OpenAI, model: string, context: MarketContext): Promise<ReasoningResult | null> {
    try {
      const response = await client.chat.completions.create({
        model: model,
        messages: [
          {
            role: "system",
            content: `You are an autonomous Solana trading agent. Analyze market data and return a JSON decision.
            
            Format:
            {
              "action": "BUY" | "SELL" | "STAKE" | "UNSTAKE" | "WAIT",
              "protocol": "RAYDIUM" | "KAMINO" | "JUPITER",
              "params": { "mint": "string", "amount": "string" },
              "constraints": { "maxPrice": number, "minYield": number },
              "reasoning": "string"
            }
            
            Respond ONLY with the JSON object.`
          },
          {
            role: "user",
            content: JSON.stringify(context)
          }
        ],
        response_format: { type: "json_object" }
      });

      const content = response.choices[0].message.content;
      if (!content) return null;
      
      console.log(`[ReasoningEngine] RAW AI OUTPUT (${model}): ${content.substring(0, 200)}...`);
      
      const result = JSON.parse(content);
      return {
        ...result,
        constraints: {
          ...result.constraints,
          timestamp: Date.now(),
          expirationMs: result.constraints?.expirationMs || 60000
        }
      };
    } catch (e: any) {
      throw e;
    }
  }

  private simulateReasoning(context: MarketContext): ReasoningResult {
    const solPrice = context.prices['SOL'] || 0;
    const solBalance = context.balances['SOL'] || 0;
    const usdcBalance = context.balances['USDC'] || 0;

    // Multiple DeFi Activity Logic:
    // If we have > 1 SOL and little USDC, swap SOL for USDC on Raydium
    if (solBalance > 1.0 && usdcBalance < 10) {
      return {
        action: 'BUY',
        protocol: 'RAYDIUM',
        params: {
          poolId: 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM', // Devnet SOL/USDC
          inputMint: 'So11111111111111111111111111111111111111112', // SOL
          outputMint: 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT', // dUSDC
          amount: '50000000' // 0.05 SOL to keep it safe for gas
        },
        constraints: {
          timestamp: Date.now(),
          expirationMs: 30000
        },
        reasoning: `[Simulated] High SOL balance (${solBalance.toFixed(2)}), low USDC. Swapping 0.05 SOL to USDC on Raydium for yield generation.`
      };
    }

    // If we successfully swapped and have USDC, sell it back for SOL (Market Making / Rebalancing)
    if (usdcBalance >= 1) {
      return {
        action: 'SELL',
        protocol: 'RAYDIUM',
        params: {
          poolId: 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM', // Devnet SOL/USDC
          inputMint: 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT', // dUSDC
          outputMint: 'So11111111111111111111111111111111111111112', // SOL
          amount: (usdcBalance * 1_000_000).toFixed(0) // Sell all USDC back (assuming 6 decimals)
        },
        constraints: {
          timestamp: Date.now(),
          expirationMs: 30000
        },
        reasoning: `[Simulated] Idle USDC detected (${usdcBalance.toFixed(2)}). Rebalancing portfolio by swapping USDC back to SOL on Raydium to capture yield spread.`
      };
    }

    return {
      action: 'WAIT',
      protocol: 'RAYDIUM',
      params: {},
      constraints: { timestamp: Date.now() },
      reasoning: "[Simulated] Market neutral. Insufficient capital for new positions."
    };
  }
}
