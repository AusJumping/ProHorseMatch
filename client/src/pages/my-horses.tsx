import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import Layout from "@/components/Layout";
import HorseCard from "@/components/HorseCard";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PlusCircle, Pencil, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Horse } from "@shared/schema";

export default function MyHorses() {
  const { user } = useAuth();
  const [location, navigate] = useLocation();
  const { toast } = useToast();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedHorseId, setSelectedHorseId] = useState<number | null>(null);
  const [questionnaire, setQuestionnaire] = useState({
    soldThroughApp: false,
    soldElsewhere: false,
    unsold: false
  });
  const queryClient = useQueryClient();
  const [prevLocation, setPrevLocation] = useState(location);

  // Fetch horses owned by the current user
  const { data: horses, isLoading, refetch } = useQuery<Horse[]>({
    queryKey: ["/api/horses/owner"],

    enabled: !!user
  });
  
  // How long each listing has been up, so the seller can renew it
  const { data: renewalData } = useQuery<{ max_days: number; listings: { horse_id: number; days_listed: number | null; due: boolean }[] }>({
    queryKey: ["/api/my-listing-renewals"],
    enabled: !!user,
  });
  const renewalInfo = new Map((renewalData?.listings ?? []).map((l) => [l.horse_id, l]));

  const handleRenew = async (horseId: number) => {
    try {
      await apiRequest("POST", `/api/horses/${horseId}/renew`);
      await queryClient.invalidateQueries({ queryKey: ["/api/my-listing-renewals"] });
      toast({ title: "Thank you", description: "Your listing will stay up for another 3 months." });
    } catch {
      toast({ title: "Error", description: "Could not renew the listing. Please try again.", variant: "destructive" });
    }
  };

  // Always refetch data when this page mounts to ensure fresh data
  useEffect(() => {
    const fetchFreshData = async () => {
      console.log('My Horses page mounted, ensuring fresh data');
      // First invalidate all horse-related queries to clear cache
      await queryClient.invalidateQueries({ queryKey: ["/api/horses"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/my-horses"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/horses/owner"] });
      
      // Force a refetch to get fresh data from server
      await refetch();
      console.log('My Horses data refreshed');
    };
    
    fetchFreshData();
  }, [queryClient, refetch]);
  
  // Additional effect to detect when returning back to this page
  useEffect(() => {
    // If we've changed location (returned to this page) from edit-horse
    if (prevLocation.includes('/edit-horse/') && location === '/my-horses') {
      console.log('Returned from edit page, refreshing horse data');
      // Force immediate refetch to get latest data
      refetch();
    }
    
    // Update previous location
    setPrevLocation(location);
  }, [location, prevLocation, refetch]);

  const handleEdit = (horseId: number) => {
    // Navigate to the edit horse page
    navigate(`/edit-horse/${horseId}`);
  };

  const handleDelete = async (horseId: number) => {
    try {
      // Send questionnaire responses with delete request
      await apiRequest("DELETE", `/api/horses/${horseId}`, {
        soldThroughApp: questionnaire.soldThroughApp,
        soldElsewhere: questionnaire.soldElsewhere,
        unsold: questionnaire.unsold
      });
      toast({
        title: "Success",
        description: "Horse listing deleted successfully",
      });
      // Reset questionnaire state
      setQuestionnaire({
        soldThroughApp: false,
        soldElsewhere: false,
        unsold: false
      });
      refetch();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to delete horse listing",
        variant: "destructive",
      });
    }
  };

  const handleAddHorse = () => {
    navigate("/add-horse");
  };

  return (
    <Layout pageTitle="My Horses">
      <div className="w-full max-w-6xl mx-auto px-4">
        <div className="flex justify-between items-center mb-6">
          <h1 className="font-accent font-bold text-2xl">My Horse Listings</h1>
          <Button onClick={handleAddHorse} className="flex items-center">
            <PlusCircle className="mr-2 h-4 w-4" />
            Add New Horse
          </Button>
        </div>

        {isLoading ? (
          <div className="text-center py-10">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto mb-4"></div>
            <p>Loading your horses...</p>
          </div>
        ) : horses?.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-xl shadow-sm">
            <div className="w-16 h-16 bg-primary bg-opacity-10 rounded-full flex items-center justify-center mx-auto mb-4">
              <PlusCircle className="h-8 w-8 text-primary" />
            </div>
            <h3 className="font-accent font-semibold text-xl mb-2">No Horses Listed Yet</h3>
            <p className="text-neutral-600 mb-6 max-w-md mx-auto">
              You haven't listed any horses for sale. Add your first horse to start connecting with potential buyers.
            </p>
            <Button onClick={handleAddHorse}>
              Add Your First Horse
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {horses?.map((horse: Horse) => (
              <div key={horse.id} className="relative flex h-full flex-col gap-2">
                <HorseCard 
                  horse={horse} 
                  onShowMore={() => navigate(`/horse/${horse.id}`)} 
                  matchStatus={{ is_liked: undefined }}
                  showPriceOnMobile={true}
                />
                {(() => {
                  const info = renewalInfo.get(horse.id);
                  if (!info || info.days_listed === null) return null;
                  return (
                    <div className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm ${info.due ? "border border-amber-300 bg-amber-50" : "bg-muted/50"}`}>
                      <span>{info.due ? `Listed ${info.days_listed} days. Is it still for sale?` : `Listed ${info.days_listed} days ago`}</span>
                      <Button size="sm" variant={info.due ? "default" : "outline"} onClick={() => handleRenew(horse.id)}>
                        {info.due ? "Yes, renew" : "Renew"}
                      </Button>
                    </div>
                  );
                })()}
                <div className="absolute top-3 right-3 flex gap-2">
                  <Button 
                    size="icon" 
                    variant="secondary" 
                    className="bg-white shadow-md hover:bg-green-50 text-green-600 hover:text-green-700 h-8 w-8"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEdit(horse.id);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button 
                    size="icon" 
                    variant="secondary" 
                    className="bg-white shadow-md hover:bg-red-50 text-red-500 hover:text-red-600 h-8 w-8"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedHorseId(horse.id);
                      setIsDeleteModalOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Horse Deletion Questionnaire Modal */}
        {isDeleteModalOpen && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto">
              <h3 className="font-accent font-bold text-xl mb-4">Delete Horse Listing</h3>
              <p className="mb-6 text-gray-600">
                Before we remove your horse listing, please help us understand what happened. 
                This information helps us improve our platform for all users.
              </p>
              
              {/* Questionnaire */}
              <div className="space-y-4 mb-6">
                <div className="flex items-start space-x-3">
                  <Checkbox 
                    id="soldThroughApp"
                    checked={questionnaire.soldThroughApp}
                    onCheckedChange={(checked) => 
                      setQuestionnaire(prev => ({
                        ...prev,
                        soldThroughApp: checked as boolean
                      }))
                    }
                    className="mt-1"
                  />
                  <label htmlFor="soldThroughApp" className="text-sm leading-relaxed cursor-pointer">
                    <span className="font-semibold">I sold this horse through ProHorseMatch</span>
                    <br />
                    <span className="text-gray-600">The buyer found my horse through this platform</span>
                  </label>
                </div>

                <div className="flex items-start space-x-3">
                  <Checkbox 
                    id="soldElsewhere"
                    checked={questionnaire.soldElsewhere}
                    onCheckedChange={(checked) => 
                      setQuestionnaire(prev => ({
                        ...prev,
                        soldElsewhere: checked as boolean
                      }))
                    }
                    className="mt-1"
                  />
                  <label htmlFor="soldElsewhere" className="text-sm leading-relaxed cursor-pointer">
                    <span className="font-semibold">I sold this horse through another channel</span>
                    <br />
                    <span className="text-gray-600">The buyer found my horse through a different platform or method</span>
                  </label>
                </div>

                <div className="flex items-start space-x-3">
                  <Checkbox 
                    id="unsold"
                    checked={questionnaire.unsold}
                    onCheckedChange={(checked) => 
                      setQuestionnaire(prev => ({
                        ...prev,
                        unsold: checked as boolean
                      }))
                    }
                    className="mt-1"
                  />
                  <label htmlFor="unsold" className="text-sm leading-relaxed cursor-pointer">
                    <span className="font-semibold">This horse is still available / not sold</span>
                    <br />
                    <span className="text-gray-600">I'm removing the listing but the horse hasn't been sold</span>
                  </label>
                </div>
              </div>

              <div className="border-t pt-4">
                <p className="text-sm text-gray-500 mb-4">
                  <strong>Note:</strong> This action cannot be undone. Your horse listing and all related messages will be permanently deleted.
                </p>
                <div className="flex gap-4 justify-end">
                  <Button 
                    variant="outline" 
                    onClick={() => {
                      setIsDeleteModalOpen(false);
                      // Reset questionnaire when canceling
                      setQuestionnaire({
                        soldThroughApp: false,
                        soldElsewhere: false,
                        unsold: false
                      });
                    }}
                  >
                    Cancel
                  </Button>
                  <Button 
                    variant="destructive"
                    onClick={() => {
                      if (selectedHorseId) {
                        handleDelete(selectedHorseId);
                        setIsDeleteModalOpen(false);
                      }
                    }}
                    disabled={!questionnaire.soldThroughApp && !questionnaire.soldElsewhere && !questionnaire.unsold}
                  >
                    Delete Horse Listing
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}